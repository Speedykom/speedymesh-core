"""What every governed DataLens service call derives its authority from (SPEED-1349).

Governance says which session is bound to which workspace; Core says who owns the
workspace. A service call is answered only when the two agree and the session is
still live, so a stolen or stale session id, a workspace of another person, another
deployment or another issuer gets nothing: not a catalogue, not a URL, not a hint.

Each way they can disagree has its own code, all answered 403, and none returns
metadata. Governance and configuration errors are not disagreements: they keep
their own, retriable, status and never read as an empty or shortened answer.
"""

import logging
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .audit import audit_event
from .client import AIGovernanceClient, AIGovernanceError
from .models import DataLensWorkspace
from .services import identity_issuer

logger = logging.getLogger(__name__)

WORKSPACE_RESOURCE_TYPE = "datalens-workspace"


@dataclass(frozen=True)
class VerifiedWorkspaceSession:
    ai_session_id: str
    feature: str
    subject: str
    deployment_id: str
    issuer: str
    workspace: DataLensWorkspace
    #: As Governance sent it, so a response repeats it unchanged.
    expires_at: str
    #: The same instant, parsed once and always timezone-aware.
    expires_at_dt: datetime


def _denied(code: str, message: str) -> AIGovernanceError:
    return AIGovernanceError(code=code, message=message, status_code=403, retryable=False)


def _session_read_failure(error: AIGovernanceError) -> AIGovernanceError:
    """What DataLens is told when Governance itself answers the session read badly.

    Governance refusing Core's own token or request is Core's or Governance's
    configuration to fix. Relayed as it came, a 401 would send DataLens off to
    refresh its own token and a 403 would read as "this session is not yours".
    So those become a 503 whose code names the cause, and Governance's own status
    and code stay in the log. An unknown session (404), a rate limit (429) and
    Governance being down or failing (5xx, unreachable) are already what they say.
    """
    status = error.status_code
    if status in (404, 429) or status >= 500 or status < 400:
        return error
    logger.warning("AI Governance refused the session read: status=%s code=%s", status, error.code)
    if status in (401, 403):
        return AIGovernanceError(
            code="AI_GOVERNANCE_AUTH_FAILED",
            message="AI Governance did not accept Core's credentials for the session read.",
            status_code=503,
            retryable=True,
            request_id=error.request_id,
        )
    return AIGovernanceError(
        code="AI_GOVERNANCE_REQUEST_REJECTED",
        message="AI Governance rejected Core's session read.",
        status_code=503,
        retryable=False,
        request_id=error.request_id,
    )


def _canonical_uuid(value: object) -> UUID | None:
    """The one accepted spelling: lowercase, hyphenated. Anything else is no match."""
    if not isinstance(value, str):
        return None
    try:
        parsed = UUID(value)
    except ValueError:
        return None
    return parsed if str(parsed) == value else None


def _session_expiry(session: dict) -> datetime | None:
    """The session's expiry as an aware datetime, or None when it is missing or unusable.

    Without a timezone, or a date that does not exist, the session cannot be trusted to be
    live, so it is not: the caller answers inactive instead of failing on a comparison.
    """
    try:
        expires_at = parse_datetime(str(session.get("expires_at") or ""))
    except ValueError:
        return None
    return None if expires_at is None or timezone.is_naive(expires_at) else expires_at


def verify_datalens_workspace_session(*, ai_session_id: str, request_id: str) -> VerifiedWorkspaceSession:
    issuer = identity_issuer()
    try:
        session = AIGovernanceClient().get_session(ai_session_id, request_id)
    except AIGovernanceError as error:
        mapped = _session_read_failure(error)
        raise mapped from (None if mapped is error else error)
    deployment_id = settings.AI_GOVERNANCE["DEPLOYMENT_ID"]

    def deny(code: str, message: str) -> AIGovernanceError:
        audit_event(
            "datalens_session_verification",
            outcome="denied",
            code=code,
            ai_session_id=ai_session_id,
            request_id=request_id,
        )
        return _denied(code, message)

    expires_at = _session_expiry(session)
    if session.get("active") is not True or expires_at is None or expires_at <= timezone.now():
        raise deny("AI_SESSION_INACTIVE", "The AI session is not active.")
    # The feature the launch created the session for (AI_GOVERNANCE_FEATURE_ID, default datalens).
    feature = settings.AI_GOVERNANCE["FEATURE_ID"]
    if session.get("feature") != feature:
        raise deny("AI_SESSION_FEATURE_MISMATCH", "The AI session does not belong to DataLens.")
    if session.get("deployment_id") != deployment_id:
        raise deny("AI_SESSION_DEPLOYMENT_MISMATCH", "The AI session belongs to another deployment.")
    resource = session.get("resource")
    workspace_id = _canonical_uuid(resource.get("id")) if isinstance(resource, dict) else None
    if workspace_id is None or resource.get("type") != WORKSPACE_RESOURCE_TYPE:
        raise deny("AI_SESSION_RESOURCE_MISMATCH", "The AI session is not bound to a DataLens workspace.")
    subject = str(session.get("subject") or "")
    if not subject:
        raise deny("AI_SESSION_SUBJECT_MISSING", "The AI session names no subject.")

    try:
        workspace = DataLensWorkspace.objects.get(id=workspace_id)
    except DataLensWorkspace.DoesNotExist:
        raise deny("DATALENS_WORKSPACE_NOT_FOUND", "The DataLens workspace does not exist.") from None
    if workspace.subject != subject:
        raise deny("DATALENS_WORKSPACE_SUBJECT_MISMATCH", "The DataLens workspace belongs to another subject.")
    if workspace.deployment_id != deployment_id:
        raise deny("DATALENS_WORKSPACE_DEPLOYMENT_MISMATCH", "The DataLens workspace belongs to another deployment.")
    if workspace.identity_issuer != issuer:
        raise deny("DATALENS_WORKSPACE_ISSUER_MISMATCH", "The DataLens workspace belongs to another issuer.")

    return VerifiedWorkspaceSession(
        ai_session_id=str(session.get("ai_session_id") or ai_session_id),
        feature=feature,
        subject=subject,
        deployment_id=deployment_id,
        issuer=issuer,
        workspace=workspace,
        expires_at=str(session["expires_at"]),
        expires_at_dt=expires_at,
    )
