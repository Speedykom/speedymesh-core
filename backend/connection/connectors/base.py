"""What every connector type shares: its field schema and the test contract.

A connector type is described once here and that description drives the
whole feature. The frontend renders the "Add a connection" form from
``fields``; the API validates submissions against the same list; ``test``
backs the Test button; ``hop_variables`` decides how a pipeline sees the
connection at run time. Adding a source type means adding
one subclass, no new screens.
"""

from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass(frozen=True)
class Field:
    key: str
    label: str
    kind: str = "text"  # text | url | number | password | select
    required: bool = True
    secret: bool = False
    default: Any = None
    placeholder: str = ""
    help: str = ""
    options: tuple = ()  # ((value, label), ...) for kind="select"
    # Shown (and validated) only when another field has one of these values,
    # e.g. {"auth_type": ("basic",)}.
    show_if: Optional[dict] = None

    def __post_init__(self):
        # Only secret fields are encrypted and kept out of API responses
        # (config is returned as it is), so a password field that forgot the
        # flag would store and serve a credential in plain text.
        if self.kind == "password" and not self.secret:
            raise ValueError(f"Field {self.key!r} is a password field, so it must be secret=True")

    def visible(self, values):
        if not self.show_if:
            return True
        return all(values.get(key) in allowed for key, allowed in self.show_if.items())

    def as_dict(self):
        return {
            "key": self.key,
            "label": self.label,
            "kind": self.kind,
            "required": self.required,
            "secret": self.secret,
            "default": self.default,
            "placeholder": self.placeholder,
            "help": self.help,
            "options": [{"value": value, "label": label} for value, label in self.options],
            "showIf": {key: list(allowed) for key, allowed in (self.show_if or {}).items()} or None,
        }


@dataclass
class TestResult:
    ok: bool
    message: str
    details: dict = field(default_factory=dict)


class ConnectorValidationError(ValueError):
    """Submitted values do not fit the connector's fields. ``errors`` maps field key to message."""

    def __init__(self, errors):
        super().__init__("Invalid data source settings")
        self.errors = errors


class Connector:
    type = ""
    label = ""
    category = ""  # health | database | api | files
    description = ""
    fields: tuple = ()

    # -- schema ---------------------------------------------------------------

    def schema(self):
        return {
            "type": self.type,
            "label": self.label,
            "category": self.category,
            "description": self.description,
            "fields": [f.as_dict() for f in self.fields],
        }

    def secret_keys(self):
        return {f.key for f in self.fields if f.secret}

    # -- validation -----------------------------------------------------------

    def normalize(self, values):
        """Validate and split submitted values into (config, secrets).

        Hidden fields (``show_if`` not met) are dropped, so switching a FHIR
        connection from bearer to basic does not keep the old token around.
        """
        values = dict(values or {})
        for f in self.fields:
            if values.get(f.key) in (None, "") and f.default is not None:
                values[f.key] = f.default

        errors = {}
        config, secrets = {}, {}
        for f in self.fields:
            if not f.visible(values):
                continue
            raw = values.get(f.key)
            if raw is None or (isinstance(raw, str) and not raw.strip()):
                if f.required:
                    errors[f.key] = f"{f.label} is required."
                continue
            try:
                cleaned = self.clean_field(f, raw)
            except ValueError as invalid:
                errors[f.key] = str(invalid)
                continue
            (secrets if f.secret else config)[f.key] = cleaned

        if not errors:
            errors.update(self.validate(config, secrets))
        if errors:
            raise ConnectorValidationError(errors)
        return config, secrets

    def clean_field(self, f, raw):
        if f.kind == "number":
            try:
                number = int(str(raw).strip())
            except ValueError as not_a_number:
                raise ValueError(f"{f.label} must be a whole number.") from not_a_number
            if number <= 0 or number > 65535:
                raise ValueError(f"{f.label} must be between 1 and 65535.")
            return number
        if f.kind == "select":
            allowed = {value for value, _ in f.options}
            if raw not in allowed:
                raise ValueError(f"{f.label} must be one of: {', '.join(sorted(allowed))}.")
            return raw
        if not isinstance(raw, str):
            raise ValueError(f"{f.label} must be text.")
        # Secrets keep their exact bytes; everything else is trimmed.
        return raw if f.secret else raw.strip()

    def validate(self, config, secrets):
        """Cross-field checks. Return {field: message}."""
        return {}

    # -- behaviour --------------------------------------------------------------

    def test(self, values) -> TestResult:
        raise NotImplementedError

    def hop_variables(self, values):
        """Variables a Hop pipeline reads this connection through (HTTP sources)."""
        return {}

    def summary(self, config):
        """One short line describing where the connection points, for cards."""
        return ""
