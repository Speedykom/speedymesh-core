import hashlib
import hmac

from authlib.oauth2.rfc6749 import ClientMixin, list_to_scope, scope_to_list
from django.core.exceptions import ValidationError
from django.db import models

from . import client_trust


def hash_client_secret(secret: str) -> str:
    # Secrets are 192 random bits from Authlib, so a plain SHA-256 is enough;
    # a password hash would only slow down every token request.
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()


class OAuthClient(models.Model, ClientMixin):
    """An agent client registered with the MCP OAuth facade (RFC 7591).

    ``client_metadata`` holds the validated registration metadata. A public
    client (``token_endpoint_auth_method`` ``none``) has no secret; for a
    confidential one only the SHA-256 of the secret is stored.
    """

    client_id = models.CharField(max_length=64, unique=True)
    client_secret_hash = models.CharField(max_length=64, blank=True, default="")
    client_id_issued_at = models.PositiveIntegerField()
    client_metadata = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.client_metadata.get("client_name") or self.client_id

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    @property
    def redirect_uris(self):
        return self.client_metadata.get("redirect_uris", [])

    @property
    def token_endpoint_auth_method(self):
        return self.client_metadata.get("token_endpoint_auth_method", "client_secret_basic")

    def get_client_id(self):
        return self.client_id

    def get_default_redirect_uri(self):
        # Only an unambiguous registration may omit redirect_uri (OAuth 2.1, 4.1.1).
        return self.redirect_uris[0] if len(self.redirect_uris) == 1 else None

    @property
    def is_read_only_client(self) -> bool:
        """Whether its redirect addresses cap it at ``mcp:read`` (SPEED-1990, ``mcp.client_trust``)."""
        return client_trust.is_read_only_client(self.client_id, self.redirect_uris)

    def registered_scopes(self) -> list[str]:
        """What the entry lists and the cap allows: the most this client may ever be granted."""
        return client_trust.cap_scopes(
            scope_to_list(self.client_metadata.get("scope", "")), self.client_id, self.redirect_uris
        )

    def get_allowed_scope(self, scope):
        if not scope:
            return ""
        allowed = set(self.registered_scopes())
        return list_to_scope([s for s in scope_to_list(scope) if s in allowed])

    def clean(self):
        """An entry may not list more than the cap allows: the ceiling and its redirect addresses (SPEED-1990).

        Checked on every save, so an edit through the Django admin, a shell or a future
        registry screen cannot widen any client past the cap.
        """
        super().clean()
        listed = scope_to_list(self.client_metadata.get("scope", ""))
        if set(client_trust.cap_scopes(listed, self.client_id, self.redirect_uris)) != set(listed):
            message = f"{client_trust.CAP_REASON} Listed scope: {' '.join(listed)}."
            raise ValidationError({"client_metadata": ValidationError(message, code="scope_above_cap")})

    def check_redirect_uri(self, redirect_uri):
        # Exact string match, no prefix or pattern matching (ADR §3).
        return redirect_uri in self.redirect_uris

    def check_client_secret(self, client_secret):
        if not self.client_secret_hash or not isinstance(client_secret, str):
            return False
        return hmac.compare_digest(hash_client_secret(client_secret), self.client_secret_hash)

    def check_endpoint_auth_method(self, method, endpoint):
        return method == self.token_endpoint_auth_method

    def check_response_type(self, response_type):
        return response_type in self.client_metadata.get("response_types", ["code"])

    def check_grant_type(self, grant_type):
        return grant_type in self.client_metadata.get("grant_types", ["authorization_code"])


class AgentAccessOptIn(models.Model):
    """A user's own switch "my account and data are reachable by agents" (SPEED-1360).

    The opt-in half of gate 5 (ADR 2026-10-09 §5), keyed by the Keycloak
    subject a grant carries. No row, or ``enabled`` off, denies with
    ``USER_OPT_OUT`` at consent and on every tool call. ``enabled_at`` is the
    last time it was switched on: a grant approved before it stays suspended,
    so switching off and on again never revives an older grant.
    """

    subject = models.CharField(max_length=255, unique=True)
    enabled = models.BooleanField(default=False)
    enabled_at = models.DateTimeField(null=True, blank=True)
    changed_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.subject}: {'on' if self.enabled else 'off'}"

    def covers(self, grant_created_at: float) -> bool:
        """Whether a grant approved at ``grant_created_at`` (epoch seconds) may act."""
        return bool(self.enabled and self.enabled_at and grant_created_at >= self.enabled_at.timestamp())
