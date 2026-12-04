"""Tables behind the assistant's process tools (SPEED-1996, RFC 0016).

``ProcessIdReservation`` is the arbiter of Core-generated process ids: the unique
``dag_id`` makes two concurrent creates unable to take the same id, whatever Airflow,
the product list or ClickHouse say at that moment. ``AgentWriteRequest`` is the retry
ledger of the assistant's writes: the same key answers with the recorded outcome
instead of acting twice, and its rows feed the cooldown and the daily cap.
"""

import uuid

from django.db import models
from django.utils import timezone


class ProcessIdReservation(models.Model):
    RESERVED = "reserved"
    CREATED = "created"
    FAILED = "failed"
    STATES = [(RESERVED, "Reserved"), (CREATED, "Created"), (FAILED, "Failed")]

    dag_id = models.CharField(max_length=64, unique=True)
    owner_subject = models.CharField(max_length=64, db_index=True)
    state = models.CharField(max_length=10, choices=STATES, default=RESERVED)
    created_at = models.DateTimeField(default=timezone.now)
    # The first unpause of an agent-created process is human-only (RFC 0016).
    human_activated_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"{self.dag_id} ({self.state})"


class AgentWriteRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subject = models.CharField(max_length=64)
    key = models.CharField(max_length=64)
    action = models.CharField(max_length=32)
    dag_id = models.CharField(max_length=64, blank=True, default="")
    fingerprint = models.CharField(max_length=64)
    status_code = models.PositiveSmallIntegerField(null=True, blank=True)
    response = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["subject", "key"], name="uniq_agent_write_subject_key")]
        indexes = [models.Index(fields=["subject", "action", "dag_id", "-created_at"])]

    def __str__(self):
        return f"{self.action} {self.dag_id or '-'} by {self.subject}"
