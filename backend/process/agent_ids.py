"""Core-generated process ids for the assistant (SPEED-1996, RFC 0016).

A process id is the Airflow DAG id, the default ClickHouse table name (dropped and
recreated on every run, in one shared database) and, by name, the only link to a
data product (``may_read_dag_dataset``, gate 7). So an assistant never picks it:
Core makes ``RESERVED_PREFIX`` plus a random suffix, and checks it against

* the reservation table: every id ever issued, kept after a failure or a delete, so
  an id is never handed out twice and a deleted process's table name is never reused;
  the unique column is the arbiter, so two concurrent creates cannot take the same id;
* Airflow (a DAG of that name, or an answer that cannot be trusted, refuses);
* the data products' names (case-insensitive).

The portal's own form and the product name serializer refuse the reserved prefix
(``process.validation``), so a person can never hold an id of this shape, and no
ClickHouse table made by a portal-created process can carry it. Core has no
ClickHouse client to list tables; the prefix is what keeps the two name spaces apart.
"""

import re
import secrets

from django.db import IntegrityError, transaction

from data_product.models import DataProduct
from utils.airflow import AirflowError, get_airflow_client

from .models import ProcessIdReservation

RESERVED_PREFIX = "agt_"
SUFFIX_BYTES = 8  # 64 random bits, 16 hex characters
ID_PATTERN = re.compile(r"^agt_[0-9a-f]{16}\Z")
MAX_ATTEMPTS = 5


class IdUnavailable(Exception):
    """No safe id could be reserved; nothing was written to Airflow."""


def has_reserved_prefix(value: object) -> bool:
    return isinstance(value, str) and value.lower().startswith(RESERVED_PREFIX)


def is_generated_id(value: object) -> bool:
    """Whether ``value`` has exactly the shape Core generates (nothing else may reach Airflow as an agent id)."""
    return isinstance(value, str) and ID_PATTERN.fullmatch(value) is not None


def _free_elsewhere(candidate: str) -> bool:
    if DataProduct.objects.filter(name__iexact=candidate).exists():
        return False
    try:
        response = get_airflow_client().get(f"/dags/{candidate}")
    except AirflowError as exc:
        raise IdUnavailable("Airflow could not be asked whether the id is free") from exc
    if response.status_code == 404:
        return True
    if response.ok:
        return False
    raise IdUnavailable("Airflow gave an answer that cannot prove the id is free")


def reserve(owner_subject: str) -> str:
    """Reserve a new id for ``owner_subject``; raises :class:`IdUnavailable` when none can be."""
    for _ in range(MAX_ATTEMPTS):
        candidate = RESERVED_PREFIX + secrets.token_hex(SUFFIX_BYTES)
        try:
            with transaction.atomic():
                row = ProcessIdReservation.objects.create(dag_id=candidate, owner_subject=owner_subject)
        except IntegrityError:
            continue  # taken by a concurrent create (or an earlier one): draw again
        if _free_elsewhere(candidate):
            return row.dag_id
        # Taken outside the table: keep the row so the id is never drawn again, draw a new one.
        ProcessIdReservation.objects.filter(pk=row.pk).update(state=ProcessIdReservation.FAILED)
    raise IdUnavailable("no free process id after several draws")


def mark(dag_id: str, state: str) -> None:
    ProcessIdReservation.objects.filter(dag_id=dag_id).update(state=state)
