import hashlib
from datetime import datetime, timedelta
from datetime import timezone as datetime_timezone
from typing import Any
from uuid import UUID

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from .models import GISEmbedGrant

GRANT_TTL_SECONDS = 300


class GrantLimitExceeded(Exception):
    pass


def subject_hash(subject: str) -> str:
    return hashlib.sha256(subject.encode("utf-8")).hexdigest()


def _expires_at(value: datetime | float) -> datetime:
    if isinstance(value, datetime):
        return value if timezone.is_aware(value) else timezone.make_aware(value, datetime_timezone.utc)
    return datetime.fromtimestamp(float(value), tz=datetime_timezone.utc)


def delete_expired_grants() -> int:
    deleted, _ = GISEmbedGrant.objects.filter(expires_at__lte=timezone.now()).delete()
    return deleted


@transaction.atomic
def store_grant(grant_id: UUID, subject: str, map_id: UUID, expires_at: datetime | float) -> None:
    now = timezone.now()
    delete_expired_grants()
    digest = subject_hash(subject)
    live_ids = list(
        GISEmbedGrant.objects.select_for_update()
        .filter(sub_hash=digest, expires_at__gt=now)
        .values_list("grant_id", flat=True)
    )
    if len(live_ids) >= settings.GIS_EMBED_MAX_LIVE_GRANTS:
        raise GrantLimitExceeded
    GISEmbedGrant.objects.create(
        grant_id=grant_id,
        sub_hash=digest,
        subject=subject,
        map_id=map_id,
        expires_at=min(_expires_at(expires_at), now + timedelta(seconds=GRANT_TTL_SECONDS)),
    )


def live_grant(grant_id: UUID | str) -> dict[str, Any] | None:
    delete_expired_grants()
    try:
        grant = GISEmbedGrant.objects.filter(grant_id=grant_id).first()
    except (TypeError, ValueError, ValidationError):
        grant = None
    if grant is None:
        return None
    return {
        "grant_id": str(grant.grant_id),
        "sub": grant.subject,
        "sub_hash": grant.sub_hash,
        "map_id": str(grant.map_id),
        "exp": grant.expires_at.timestamp(),
    }


def delete_grant(grant_id: UUID | str) -> None:
    try:
        GISEmbedGrant.objects.filter(grant_id=grant_id).delete()
    except ValidationError:
        return


def revoke_subject_grants(subject: str) -> None:
    GISEmbedGrant.objects.filter(sub_hash=subject_hash(subject)).delete()
