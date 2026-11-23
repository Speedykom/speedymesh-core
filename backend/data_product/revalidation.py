"""Running a product's contract validation again, on request (SPEED-1865).

The same validation as when new data lands or the contract changes
(data_contract.views.trigger_validation), against the same file and contract:
the product's latest data at <owner>/<name>/<name>.parquet in the
data-products bucket, and the exact data contract version the product uses. It runs in the background, because a run
can hold the contract's lock for up to a minute; the caller learns it is done
from the new result, as with any other run.

"A run is in progress" is that contract's validation lock being held, so a run
started here, by new data or by a contract change all count, in every process
that shares the lock directory.
"""

import logging
import os
import tempfile
import threading
import time
from datetime import datetime, timezone

import portalocker
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import connection
from minio.error import S3Error
from portalocker.exceptions import LockException

from data_contract import run_steps
from utils.minio import client

logger = logging.getLogger(__name__)


class CannotRun(Exception):
    """Why a run cannot start; ``code`` is what the page words for the person."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


def contract_id_of(product):
    """The data contract the product uses: its validation lock is the run's lock."""
    version = product.data_contract_version
    return str(version.data_contract_id) if version else None


def data_file_of(product):
    """The product's latest data, where the pipeline writes it."""
    try:
        owner_id = product.owner_id
    except ValidationError:
        return None
    filepath = f"{owner_id}/{product.name}/{product.name}.parquet"
    return {"location": f"s3://{settings.DATA_PRODUCTS_BUCKET_NAME}/{filepath}", "filepath": filepath}


def lock_path(contract_id):
    # The path trigger_validation locks, so both see the same run.
    return os.path.join(tempfile.gettempdir(), f"datacontract_{contract_id}.lock")


def is_running(contract_id):
    lock = portalocker.Lock(lock_path(contract_id), mode="a", flags=portalocker.LOCK_EX | portalocker.LOCK_NB)
    try:
        lock.acquire(timeout=0)
    except LockException:
        return True
    lock.release()
    return False


def run_state(contract_id, product_id=None):
    """Where the product's run is, or None when no run of it is going (SPEED-1885).

    ``seconds``: how long it has been going. The run sets the lock file's time
    when it takes the lock (validation_lock), so this holds after a reload and
    for a run started by new data too, and is counted on the server, so the
    browser's clock does not matter. ``step``: getting ready, checking the data
    or saving the result, as the run reports it (data_contract.run_steps).
    ``started_at``: when the run took the lock, on the server's clock. The
    run's result starts after it, so after a reload the page can tell this
    run's result from an older one, whichever request answers first.

    Products can share a contract, and so its lock: a run of another product
    is not this product's run, since its result goes to the other product.
    """
    step = run_steps.current(contract_id)
    if step and product_id and step["product"] and step["product"] != str(product_id):
        return None
    if not is_running(contract_id):
        # The result is saved after the lock is let go: still the same run.
        saving = step and step["step"] == run_steps.SAVING and step["since"] < run_steps.SAVING_COUNTS_FOR_SECONDS
        if not saving:
            return None
    try:
        started = os.path.getmtime(lock_path(contract_id))
    except OSError:
        started = time.time()
    return {
        "seconds": max(0, int(time.time() - started)),
        "step": step["step"] if step else None,
        "started_at": datetime.fromtimestamp(started, tz=timezone.utc).isoformat(timespec="milliseconds"),
    }


def busy_with_another_product(contract_id, product_id):
    """Whether a run of another product on the same contract is going (SPEED-1885).

    While it is, this product cannot be validated: they share the contract's lock.
    """
    return run_state(contract_id, product_id) is None and run_state(contract_id) is not None


def usual_seconds(product, runs=5):
    """How long this product's last runs took, as the middle value; None before any run."""
    from data_product.models import ValidationResult

    times = ValidationResult.objects.filter(data_product=product).order_by("-timestamp_end")
    durations = sorted(
        (end - start).total_seconds()
        for start, end in times.values_list("timestamp_start", "timestamp_end")[:runs]
        if start and end and end >= start
    )
    if not durations:
        return None
    return max(1, round(durations[len(durations) // 2]))


def check(product):
    """The contract version and file a run would use, or CannotRun saying why not."""
    version = product.data_contract_version
    if version is None:
        raise CannotRun("NO_CONTRACT")
    data_file = data_file_of(product)
    if data_file is None:
        raise CannotRun("NO_DATA")
    try:
        client.stat_object(settings.DATA_PRODUCTS_BUCKET_NAME, data_file["filepath"])
    except S3Error as missing:
        raise CannotRun("NO_DATA") from missing
    contract_id = str(version.data_contract_id)
    if is_running(contract_id):
        # Products can share a contract and so its lock: say whose run it is.
        raise CannotRun(
            "OTHER_PRODUCT_RUNNING" if busy_with_another_product(contract_id, product.id) else "VALIDATION_RUNNING"
        )
    return version, data_file


def run(version, data_file, product_id):
    """The run itself, as the webhook does it, with the same live update."""
    from data_contract.views import trigger_validation

    result = trigger_validation(version, data_file, product_id)
    if "error" in result:
        logger.warning("Validation run again for %s did not complete: %s", product_id, result["error"])
        return
    try:
        async_to_sync(get_channel_layer().group_send)(
            f"data_product_{product_id}",
            {
                "type": "validation_update",
                "payload": {"data_product_id": str(product_id), "validation_id": str(result["id"])},
            },
        )
    except Exception:
        logger.exception("Could not announce the validation of %s", product_id)


def _run_in_background(version, data_file, product_id):
    # The thread opened its own database connection; close it when done.
    try:
        run(version, data_file, product_id)
    except Exception:
        logger.exception("Validation run again for %s failed", product_id)
    finally:
        connection.close()


def start(product):
    """Start a run in the background, or raise CannotRun."""
    version, data_file = check(product)
    threading.Thread(
        target=_run_in_background,
        args=(version, data_file, product.id),
        daemon=True,
        name=f"revalidate-{product.id}",
    ).start()
