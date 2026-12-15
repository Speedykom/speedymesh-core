"""Redis state of the MCP OAuth facade (SPEED-1326, ported from speedymesh-mcp PR 4).

Key layout under ``speedymesh:mcp:oauth:``::

    txn:{id}                  pending authorization (Keycloak login + consent)
    grant:{id}                grant with the encrypted Keycloak tokens
    grant-tokens:{id}         keys of the MCP codes and tokens issued for a grant
    user-grants:{subject}     grant ids of one user
    grants                    every grant id (administrator listing)
    code:{sha256}             one-time MCP authorization code
    code-used:{sha256}        marker of a redeemed code (replay detection)
    at:{sha256}               MCP access token
    rt:{sha256}               MCP refresh token
    rt-used:{sha256}          marker of a rotated refresh token (reuse detection)
    refresh-lock:{grant id}   single-flight lock of a Keycloak refresh
    client-metadata:{sha256}         validated Client ID Metadata Document (SPEED-1398)
    client-metadata-failed:{sha256}  marker of a document that could not be used

Codes and tokens are stored only under their SHA-256, so a Redis dump holds no
usable credential. Keycloak tokens are AES-256-GCM encrypted with the
deployment's ``AEAD_KEY`` before they are written. Registered clients live in
the database (``mcp.models.OAuthClient``); clients identified by a metadata
document are only cached here, for a short time.
"""

import hashlib
import json
import secrets
import time
from functools import lru_cache

import redis
from django.conf import settings

from utils.aead import AeadError, decrypt_text, encrypt_text

from .records import AuthorizationCode, Grant, IssuedToken, PendingAuthorization, UpstreamTokens

UPSTREAM_CONTEXT = "mcp.oauth.upstream-tokens"
# Seconds a Keycloak refresh may hold a grant's lock; mcp.keycloak keeps every
# Keycloak request well below it (KEYCLOAK_TIMEOUT).
REFRESH_LOCK_TIMEOUT = 15


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_secret() -> str:
    """A new opaque credential with 256 bits of entropy."""
    return secrets.token_urlsafe(32)


# Every MCP access and refresh token starts with this prefix, so Core recognises
# one presented as a bearer even after it expired, was rotated or its grant was
# revoked, when the store no longer holds it (SPEED-1358, ADR §4).
MCP_TOKEN_PREFIX = "smcp_"


def new_token(kind: str) -> str:
    """A new MCP token of ``kind`` (``at`` or ``rt``): the prefix, the kind and a secret."""
    return f"{MCP_TOKEN_PREFIX}{kind}_{new_secret()}"


def is_mcp_token(token: str) -> bool:
    """Whether ``token`` has the shape of an MCP token, live or not."""
    return token.startswith(MCP_TOKEN_PREFIX)


@lru_cache
def redis_client() -> redis.Redis:
    return redis.Redis.from_url(
        settings.MCP_REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=5,
        socket_timeout=5,
    )


def seal(tokens: UpstreamTokens) -> str:
    return encrypt_text(tokens.model_dump_json(), context=UPSTREAM_CONTEXT)


def unseal(sealed: str) -> UpstreamTokens | None:
    """The stored Keycloak tokens, or None when they cannot be decrypted (callers fail closed)."""
    try:
        return UpstreamTokens.model_validate_json(decrypt_text(sealed, context=UPSTREAM_CONTEXT))
    except (AeadError, ValueError):
        return None


class GrantStore:
    def __init__(self, client: redis.Redis | None = None, prefix: str = "speedymesh:mcp:oauth:"):
        self._redis = client if client is not None else redis_client()
        self._prefix = prefix

    def _key(self, *parts: str) -> str:
        return self._prefix + ":".join(parts)

    # ---- pending authorizations ----

    def save_pending(self, pending: PendingAuthorization, ttl: int) -> None:
        self._redis.set(self._key("txn", pending.id), pending.model_dump_json(), ex=ttl)

    def update_pending(self, pending: PendingAuthorization) -> None:
        self._redis.set(self._key("txn", pending.id), pending.model_dump_json(), keepttl=True, xx=True)

    def get_pending(self, pending_id: str) -> PendingAuthorization | None:
        raw = self._redis.get(self._key("txn", pending_id))
        return PendingAuthorization.model_validate_json(raw) if raw else None

    def pop_pending(self, pending_id: str) -> PendingAuthorization | None:
        """Atomically take a pending authorization so it can be completed only once."""
        raw = self._redis.getdel(self._key("txn", pending_id))
        return PendingAuthorization.model_validate_json(raw) if raw else None

    # ---- grants ----

    def save_grant(self, grant: Grant, ttl: int) -> None:
        pipe = self._redis.pipeline(transaction=True)
        pipe.set(self._key("grant", grant.id), grant.model_dump_json(), ex=ttl)
        pipe.sadd(self._key("user-grants", grant.user.subject), grant.id)
        pipe.sadd(self._key("grants"), grant.id)
        pipe.execute()

    def update_grant(self, grant: Grant, ttl: int) -> bool:
        """Replace a grant that still exists and extend its lifetime."""
        stored = self._redis.set(self._key("grant", grant.id), grant.model_dump_json(), ex=ttl, xx=True)
        if stored:
            self._redis.expire(self._key("grant-tokens", grant.id), ttl)
        return bool(stored)

    def get_grant(self, grant_id: str) -> Grant | None:
        raw = self._redis.get(self._key("grant", grant_id))
        return Grant.model_validate_json(raw) if raw else None

    def list_grants(self, subject: str | None = None) -> list[Grant]:
        """Live grants of one user, or of every user when ``subject`` is None."""
        index = self._key("user-grants", subject) if subject else self._key("grants")
        grants, expired = [], []
        for grant_id in sorted(self._redis.smembers(index)):
            grant = self.get_grant(grant_id)
            if grant is None:
                expired.append(grant_id)
            else:
                grants.append(grant)
        if expired:
            self._redis.srem(index, *expired)
        return grants

    def touch_grant(self, grant_id: str) -> None:
        """Remember that the grant was used just now, for the connected-apps page (SPEED-1991).

        Lives as long as the grant and is dropped with it. Never part of an allow or deny decision.
        """
        ttl = self._redis.ttl(self._key("grant", grant_id))
        if ttl > 0:
            self._redis.set(self._key("last-used", grant_id), str(int(time.time())), ex=ttl)

    def grant_usage(self, grant_id: str) -> tuple[float | None, float | None]:
        """When the grant was last used and when it expires (epoch seconds); None when unknown."""
        raw = self._redis.get(self._key("last-used", grant_id))
        ttl = self._redis.ttl(self._key("grant", grant_id))
        try:
            last_used = float(raw) if raw else None
        except ValueError:
            last_used = None
        return last_used, (time.time() + ttl if ttl > 0 else None)

    def delete_grant(self, grant_id: str) -> Grant | None:
        """Delete a grant, every code and token issued for it and its Keycloak tokens."""
        raw = self._redis.getdel(self._key("grant", grant_id))
        token_keys = self._redis.smembers(self._key("grant-tokens", grant_id))
        pipe = self._redis.pipeline(transaction=True)
        if token_keys:
            pipe.delete(*token_keys)
        pipe.delete(self._key("grant-tokens", grant_id))
        pipe.delete(self._key("last-used", grant_id))
        pipe.srem(self._key("grants"), grant_id)
        grant = Grant.model_validate_json(raw) if raw else None
        if grant is not None:
            pipe.srem(self._key("user-grants", grant.user.subject), grant_id)
        pipe.execute()
        return grant

    def _track(self, grant_id: str, key: str) -> None:
        tracked = self._key("grant-tokens", grant_id)
        self._redis.sadd(tracked, key)
        ttl = self._redis.ttl(self._key("grant", grant_id))
        if ttl > 0:
            self._redis.expire(tracked, ttl)

    def refresh_lock(self, grant_id: str, timeout: int = REFRESH_LOCK_TIMEOUT):
        """Single-flight lock for refreshing a grant's Keycloak tokens (ADR §3)."""
        return self._redis.lock(self._key("refresh-lock", grant_id), timeout=timeout, blocking_timeout=timeout)

    # ---- Client ID Metadata Documents ----

    def get_client_metadata(self, client_id: str) -> dict | None:
        raw = self._redis.get(self._key("client-metadata", token_hash(client_id)))
        try:
            metadata = json.loads(raw) if raw else None
        except ValueError:
            return None
        return metadata if isinstance(metadata, dict) else None

    def save_client_metadata(self, client_id: str, metadata: dict, ttl: int) -> None:
        self._redis.set(self._key("client-metadata", token_hash(client_id)), json.dumps(metadata), ex=ttl)

    def client_metadata_failed(self, client_id: str) -> bool:
        return bool(self._redis.get(self._key("client-metadata-failed", token_hash(client_id))))

    def mark_client_metadata_failed(self, client_id: str, ttl: int) -> None:
        self._redis.set(self._key("client-metadata-failed", token_hash(client_id)), "1", ex=ttl)

    # ---- authorization codes ----

    def save_code(self, code: str, record: AuthorizationCode, ttl: int) -> None:
        key = self._key("code", token_hash(code))
        self._redis.set(key, record.model_dump_json(), ex=ttl)
        self._track(record.grant_id, key)

    def consume_code(self, code: str, ttl: int) -> AuthorizationCode | None:
        """Redeem a code exactly once; a second redemption returns None."""
        digest = token_hash(code)
        raw = self._redis.getdel(self._key("code", digest))
        if not raw:
            return None
        record = AuthorizationCode.model_validate_json(raw)
        self._redis.set(self._key("code-used", digest), record.grant_id, ex=ttl)
        return record

    def redeemed_code_grant(self, code: str) -> str | None:
        """The grant of an already redeemed code, when the code is replayed."""
        return self._redis.get(self._key("code-used", token_hash(code)))

    # ---- access and refresh tokens ----

    def save_token(self, kind: str, token: str, record: IssuedToken, ttl: int) -> None:
        key = self._key(kind, token_hash(token))
        self._redis.set(key, record.model_dump_json(), ex=ttl)
        self._track(record.grant_id, key)

    def get_access_token(self, token: str) -> IssuedToken | None:
        raw = self._redis.get(self._key("at", token_hash(token)))
        return IssuedToken.model_validate_json(raw) if raw else None

    def get_refresh_token(self, token: str) -> IssuedToken | None:
        raw = self._redis.get(self._key("rt", token_hash(token)))
        return IssuedToken.model_validate_json(raw) if raw else None

    def consume_refresh_token(self, token: str, ttl: int) -> IssuedToken | None:
        """Rotate a refresh token out exactly once; a second use returns None."""
        digest = token_hash(token)
        raw = self._redis.getdel(self._key("rt", digest))
        if not raw:
            return None
        record = IssuedToken.model_validate_json(raw)
        self._redis.set(self._key("rt-used", digest), record.grant_id, ex=ttl)
        return record

    def rotated_refresh_grant(self, token: str) -> str | None:
        """The grant of an already rotated refresh token, when it is reused."""
        return self._redis.get(self._key("rt-used", token_hash(token)))
