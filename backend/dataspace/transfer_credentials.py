"""Resolve the credential a transfer target is reached with.

A HTTP-PUSH target names its bearer token by reference (`auth_token_ref`), never by value. The worker
resolves the reference right before it sends, and the token is never stored, logged or audited.

`SettingsCredentialResolver` is a stand-in for EDC (Eclipse Dataspace Components) credential resolution:
it looks the reference up in `DATASPACE_TRANSFER_TOKEN_REFS`. Swap the class through
`DATASPACE_TRANSFER_CREDENTIAL_RESOLVER` once a vault or EDC-backed resolver exists.
"""

from abc import ABC, abstractmethod

from django.conf import settings
from django.utils.module_loading import import_string


class TransferCredentialResolver(ABC):
    @abstractmethod
    def resolve(self, ref):
        """Return the token behind `ref`, or None when the reference is unknown."""


class SettingsCredentialResolver(TransferCredentialResolver):
    def resolve(self, ref):
        if not ref or not isinstance(ref, str):
            return None
        refs = getattr(settings, "DATASPACE_TRANSFER_TOKEN_REFS", None) or {}
        token = refs.get(ref)
        return token if isinstance(token, str) and token else None


def get_credential_resolver():
    return import_string(settings.DATASPACE_TRANSFER_CREDENTIAL_RESOLVER)()
