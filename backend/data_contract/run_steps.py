"""Which step a contract's validation run is on, for the Quality tab's progress bar (SPEED-1885).

A run goes through three steps: getting ready, checking the data, and saving the
result. It writes the step it is on, with the product it validates, to a small
file of its own next to the contract's lock, so any process that shares the lock
directory can tell people where the run is. Each run has its own file and
removes only that one when it is done, so a run that starts as another ends
never loses its step. The newest file is the run going on.

The result is saved after the run lets go of its lock, so "saving" also counts
as running, for a short while only: a file left by a run that died must not
show a run forever.
"""

import glob
import json
import logging
import os
import tempfile
import time

logger = logging.getLogger(__name__)

PREPARING = "preparing"
CHECKING = "checking"
SAVING = "saving"
STEPS = (PREPARING, CHECKING, SAVING)

# How long a "saving" step counts as a run still going, after the lock is let go.
SAVING_COUNTS_FOR_SECONDS = 60
# Files left by runs that died are removed once they are this old.
LEFTOVER_SECONDS = 3600


def step_path(contract_id, run_id):
    return os.path.join(tempfile.gettempdir(), f"datacontract_{contract_id}.{run_id}.step")


def _paths(contract_id):
    return glob.glob(os.path.join(tempfile.gettempdir(), f"datacontract_{contract_id}.*.step"))


def mark(contract_id, step, product_id, run_id):
    """Record the step the run is on. Never stops the run if the file cannot be written."""
    path = step_path(contract_id, run_id)
    record = {"step": step, "product": str(product_id) if product_id else None}
    try:
        # Written aside then moved, so a reader never sees half a record.
        with open(f"{path}.tmp", "w") as step_file:
            json.dump(record, step_file)
        os.replace(f"{path}.tmp", path)
    except OSError:
        logger.debug("Could not record the validation step of %s", contract_id, exc_info=True)
    if step == PREPARING:
        _remove_leftovers(contract_id)


def clear(contract_id, run_id):
    """Remove this run's step; other runs' steps are theirs."""
    try:
        os.remove(step_path(contract_id, run_id))
    except OSError:
        pass


def _remove_leftovers(contract_id):
    for path in _paths(contract_id):
        try:
            if time.time() - os.path.getmtime(path) > LEFTOVER_SECONDS:
                os.remove(path)
        except OSError:
            pass


def current(contract_id):
    """The newest run's step, the product it validates and how many seconds ago the step began, or None."""
    newest = None
    for path in _paths(contract_id):
        try:
            changed = os.path.getmtime(path)
            with open(path) as step_file:
                record = json.load(step_file)
        except (OSError, ValueError):
            continue
        if isinstance(record, dict) and record.get("step") in STEPS and (newest is None or changed > newest[0]):
            newest = (changed, record)
    if newest is None:
        return None
    changed, record = newest
    return {"step": record["step"], "product": record.get("product"), "since": time.time() - changed}
