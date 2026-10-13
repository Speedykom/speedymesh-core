"""Authenticated encryption (AES-256-GCM) for sensitive backend text values.

Use this to encrypt secrets at rest (e.g. stored passwords/tokens) instead of
static-IV AES-CBC. The envelope format is self-describing so future versions
can be introduced without guessing which algorithm produced an existing
value. Callers must supply a stable context; it is authenticated as
associated data and prevents an envelope from being replayed in a different
subsystem.

Example:
    from utils.aead import encrypt_text, decrypt_text

    envelope = encrypt_text("s3cret", context="pipeline.source_password")
    plaintext = decrypt_text(envelope, context="pipeline.source_password")
"""

from __future__ import annotations

import base64
import os
import re

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

KEY_ENVIRONMENT_VARIABLE = "AEAD_KEY"
KEY_LENGTH = 32
NONCE_LENGTH = 12
TAG_LENGTH = 16
VERSION = "v1"
ENVELOPE_PREFIX = f"aead.{VERSION}."
ASSOCIATED_DATA_NAMESPACE = f"speedymesh.backend.aead.{VERSION}"
URLSAFE_BASE64_KEY = re.compile(r"^[A-Za-z0-9_-]{43}=$")
SAFE_ERROR_MESSAGE = "Unable to process protected value"


class AeadError(Exception):
    """Safe public error for all authenticated-encryption failures."""

    def __init__(self) -> None:
        super().__init__(SAFE_ERROR_MESSAGE)


def encrypt_text(value: str, *, context: str) -> str:
    """Encrypt a text value into a versioned AES-256-GCM envelope."""

    try:
        if not isinstance(value, str):
            raise TypeError("value must be text")

        key = _load_key()
        associated_data = _associated_data(context)
        nonce = os.urandom(NONCE_LENGTH)
        encrypted_value = AESGCM(key).encrypt(
            nonce,
            value.encode("utf-8"),
            associated_data,
        )
        payload = base64.urlsafe_b64encode(nonce + encrypted_value).decode("ascii")
        return f"{ENVELOPE_PREFIX}{payload}"
    except Exception:
        raise AeadError() from None


def decrypt_text(envelope: str, *, context: str) -> str:
    """Authenticate and decrypt a versioned AES-256-GCM text envelope."""

    try:
        if not isinstance(envelope, str):
            raise TypeError("envelope must be text")
        if not envelope.startswith(ENVELOPE_PREFIX):
            raise ValueError("unsupported envelope version")

        encoded_payload = envelope[len(ENVELOPE_PREFIX) :]
        payload = base64.b64decode(
            encoded_payload.encode("ascii"),
            altchars=b"-_",
            validate=True,
        )
        if base64.urlsafe_b64encode(payload).decode("ascii") != encoded_payload:
            raise ValueError("encrypted payload is not canonical base64")
        if len(payload) < NONCE_LENGTH + TAG_LENGTH:
            raise ValueError("encrypted payload is too short")

        key = _load_key()
        associated_data = _associated_data(context)
        nonce = payload[:NONCE_LENGTH]
        encrypted_value = payload[NONCE_LENGTH:]
        plaintext = AESGCM(key).decrypt(
            nonce,
            encrypted_value,
            associated_data,
        )
        return plaintext.decode("utf-8")
    except Exception:
        raise AeadError() from None


def key_is_valid() -> bool:
    """Whether AEAD_KEY is set to a usable key, for startup checks of the features that need it."""

    try:
        _load_key()
    except ValueError:
        return False
    return True


def _load_key() -> bytes:
    encoded_key = os.getenv(KEY_ENVIRONMENT_VARIABLE, "")
    if not URLSAFE_BASE64_KEY.fullmatch(encoded_key):
        raise ValueError("invalid AEAD key encoding")

    key = base64.b64decode(
        encoded_key.encode("ascii"),
        altchars=b"-_",
        validate=True,
    )
    if len(key) != KEY_LENGTH:
        raise ValueError("invalid AEAD key length")
    return key


def _associated_data(context: str) -> bytes:
    if not isinstance(context, str) or not context:
        raise ValueError("context must be non-empty text")
    return f"{ASSOCIATED_DATA_NAMESPACE}:{context}".encode("utf-8")
