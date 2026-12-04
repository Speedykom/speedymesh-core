"""The retry ledger of the assistant's writes (SPEED-1996, RFC 0010 retry keys).

One row per (user, retry key). The unique constraint is the arbiter: of two concurrent
requests with the same key exactly one proceeds, the other sees ``IN_PROGRESS``. A
finished request keeps its answer, so a repeat returns it instead of acting twice; the
same key with a different request is a ``CONFLICT``. A request that failed is removed
(``abandon``), so the same key can be retried. A create whose outcome is unknown (the
scheduler call timed out) is kept with its reserved id (``keep_for_retry``): the retry
claims it (``RESUME``) and finishes that process instead of making a second one. The rows
also feed the cooldown and the daily cap of ``trigger_run``.
"""

import hashlib
import json
import re
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import AgentWriteRequest

RETRY_KEY_PATTERN = re.compile(r"^[A-Za-z0-9_.-]{8,64}\Z")

NEW, REPLAY, IN_PROGRESS, CONFLICT, RESUME = "new", "replay", "in_progress", "conflict", "resume"
# ``status_code`` of an unfinished row whose outcome is unknown and that a retry may take over.
RESUMABLE = 0


def fingerprint(action: str, dag_id: str, payload: dict) -> str:
    body = json.dumps([action, dag_id, payload], sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(body.encode()).hexdigest()


def begin(subject: str, key: str, action: str, dag_id: str, fp: str) -> tuple[str, AgentWriteRequest]:
    try:
        with transaction.atomic():
            row = AgentWriteRequest.objects.create(
                subject=subject, key=key, action=action, dag_id=dag_id, fingerprint=fp
            )
        return NEW, row
    except IntegrityError:
        row = AgentWriteRequest.objects.get(subject=subject, key=key)
        if row.fingerprint != fp or row.action != action:
            return CONFLICT, row
        if row.response is None:
            if row.status_code == RESUMABLE and _claim(row):
                return RESUME, row
            return IN_PROGRESS, row
        return REPLAY, row


def _claim(row: AgentWriteRequest) -> bool:
    """Take over a resumable row; of two concurrent retries exactly one wins."""
    taken = AgentWriteRequest.objects.filter(pk=row.pk, response__isnull=True, status_code=RESUMABLE).update(
        status_code=None
    )
    return taken == 1


def attach_id(row: AgentWriteRequest, dag_id: str) -> None:
    """Remember the id reserved for this request, before the scheduler is asked to create it."""
    AgentWriteRequest.objects.filter(pk=row.pk).update(dag_id=dag_id)
    row.dag_id = dag_id


def keep_for_retry(row: AgentWriteRequest) -> None:
    AgentWriteRequest.objects.filter(pk=row.pk, response__isnull=True).update(status_code=RESUMABLE)


def complete(row: AgentWriteRequest, status_code: int, response: dict) -> None:
    AgentWriteRequest.objects.filter(pk=row.pk).update(status_code=status_code, response=response)


def abandon(row: AgentWriteRequest) -> None:
    AgentWriteRequest.objects.filter(pk=row.pk, response__isnull=True).delete()


def trigger_limit(subject: str, dag_id: str, exclude: AgentWriteRequest) -> tuple[str, int] | None:
    """``("cooldown"|"daily_cap", retry_after_seconds)`` when ``subject`` may not start another run of ``dag_id``."""
    now = timezone.now()
    rows = AgentWriteRequest.objects.filter(subject=subject, action="trigger_run", dag_id=dag_id).exclude(pk=exclude.pk)
    cooldown = int(settings.PROCESS_AGENT_TRIGGER_COOLDOWN_SECONDS)
    latest = rows.order_by("-created_at").first()
    if latest is not None and cooldown > 0 and now - latest.created_at < timedelta(seconds=cooldown):
        return "cooldown", max(1, cooldown - int((now - latest.created_at).total_seconds()))
    cap = int(settings.PROCESS_AGENT_TRIGGER_DAILY_CAP)
    if rows.filter(created_at__gte=now - timedelta(days=1)).count() >= cap:
        oldest = rows.filter(created_at__gte=now - timedelta(days=1)).order_by("created_at").first()
        return "daily_cap", max(1, int((oldest.created_at + timedelta(days=1) - now).total_seconds()))
    return None
