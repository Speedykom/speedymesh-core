import re

from rest_framework import serializers
from rest_framework.settings import api_settings

#: One rule for an admin-chosen identifier (policy / profile ids). Shared by the
#: create serializer and the activate view's path parameter so they cannot drift.
ADMIN_ID_PATTERN = r"^[A-Za-z0-9._-]{1,100}$"
_ADMIN_ID_RE = re.compile(ADMIN_ID_PATTERN)


def is_safe_admin_id(value: object) -> bool:
    """True for a well-formed id that is not a dot-segment (``.`` / ``..``).

    ``.`` and ``..`` satisfy the character class but are path traversal when
    interpolated into a Governance URL, so they are rejected everywhere.
    """
    return isinstance(value, str) and _ADMIN_ID_RE.fullmatch(value) is not None and value not in {".", ".."}


class AdminIdField(serializers.RegexField):
    def __init__(self, **kwargs):
        super().__init__(ADMIN_ID_PATTERN, **kwargs)

    def to_internal_value(self, data):
        value = super().to_internal_value(data)
        if not is_safe_admin_id(value):
            self.fail("invalid")
        return value


class StrictSerializer(serializers.Serializer):
    def to_internal_value(self, data):
        if not isinstance(data, dict):
            # Keyed, like DRF's own: a bare message renders as a list, which
            # DRF cannot turn into an error response, so a list body was a 500.
            raise serializers.ValidationError({api_settings.NON_FIELD_ERRORS_KEY: ["Expected a JSON object."]})
        unknown = set(data) - set(self.fields)
        if unknown:
            raise serializers.ValidationError({"unknown_fields": sorted(unknown)})
        return super().to_internal_value(data)


class OptionalReasonField(serializers.CharField):
    def __init__(self, **kwargs):
        super().__init__(required=False, allow_blank=True, max_length=500, default="", **kwargs)

    def to_internal_value(self, data):
        return super().to_internal_value(data).strip()


class AISessionCreateSerializer(StrictSerializer):
    data_product_id = serializers.UUIDField()


#: DataLens's own id for a call, kept in the audit record next to ours.
CLIENT_REQUEST_ID_PATTERN = r"^[A-Za-z0-9._:-]{1,128}$"


class DataProductExchangeSerializer(StrictSerializer):
    ai_session_id = serializers.UUIDField()
    data_product_id = serializers.UUIDField()
    request_id = serializers.RegexField(CLIENT_REQUEST_ID_PATTERN)
    #: The object version DataLens imported. A different current version is a 409.
    #: An etag or a version id: no whitespace, quotes or control characters, so it is safe in logs.
    expected_version = serializers.RegexField(r"^[A-Za-z0-9._:=+/-]{1,256}$", required=False)


class DataLensSessionBindingSerializer(StrictSerializer):
    ai_session_id = serializers.UUIDField()


class DataLensCatalogueSerializer(StrictSerializer):
    ai_session_id = serializers.UUIDField()
    page = serializers.IntegerField(min_value=1, default=1)
    page_size = serializers.IntegerField(min_value=1, max_value=100, default=50)
    search = serializers.CharField(max_length=100, allow_blank=True, default="")


class DataLensAuthorizeSerializer(StrictSerializer):
    ai_session_id = serializers.UUIDField()
    data_product_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=50)
    request_id = serializers.RegexField(CLIENT_REQUEST_ID_PATTERN)

    def validate_data_product_ids(self, value):
        canonical = [str(product_id) for product_id in value]
        if len(set(canonical)) != len(canonical):
            raise serializers.ValidationError("Each product may appear once.")
        return canonical


class ChildBudgetWriteSerializer(StrictSerializer):
    """One scope's monthly allowance, in either or both dimensions.

    ``limit_tokens``/``limit_micros`` are nullable, not merely optional:
    ``null`` means this dimension does not constrain the scope, while ``0``
    means deny-all for it. The caller must say which one it means -- treating
    an omitted value as ``0`` would silently convert "no cost limit" into
    "block everything", which is the most damaging mistake available here.
    ``limit_tokens`` stays a required key (matching the pre-existing
    contract) so a write is always explicit about the token dimension;
    ``limit_micros``/``currency`` are new and optional, since most budgets
    remain token-only.
    """

    limit_tokens = serializers.IntegerField(allow_null=True, min_value=0, max_value=1_000_000_000_000)
    limit_micros = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        max_value=1_000_000_000_000_000,
    )
    currency = serializers.RegexField(
        r"^[A-Za-z]{3}$",
        required=False,
        allow_blank=True,
        error_messages={"invalid": "currency must be a three-letter ISO 4217 code."},
    )
    reason = OptionalReasonField()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        # A cost limit with no currency is not a usable value -- Governance
        # would have to guess or refuse, and guessing (defaulting to USD, say)
        # is exactly the kind of silent assumption a budget write must not
        # make. Rejected here, before the round trip, mirrors Governance's own
        # INVALID_CURRENCY refusal rather than depending on it.
        if attrs.get("limit_micros") is not None and not attrs.get("currency"):
            raise serializers.ValidationError({"currency": "A cost limit (limit_micros) requires a currency."})
        if attrs.get("currency"):
            attrs["currency"] = attrs["currency"].upper()
        return attrs


class ChildEntitlementWriteSerializer(StrictSerializer):
    enabled = serializers.BooleanField()
    reason = OptionalReasonField()


class ReasonSerializer(StrictSerializer):
    reason = OptionalReasonField()


class FeatureWriteSerializer(StrictSerializer):
    enabled = serializers.BooleanField()
    reason = OptionalReasonField()


class ChildRequestLimitWriteSerializer(StrictSerializer):
    """One scope's request limits of an access-only feature (SPEED-1355).

    Every limit is a required key and nullable: ``null`` inherits from the
    level above, a number tightens it (``0`` blocks). A level can never widen
    what the level above allows; Governance takes the smallest value.
    """

    burst_per_minute = serializers.IntegerField(allow_null=True, min_value=0, max_value=100_000)
    daily_calls = serializers.IntegerField(allow_null=True, min_value=0, max_value=10_000_000)
    concurrency = serializers.IntegerField(allow_null=True, min_value=0, max_value=1_000)
    reason = OptionalReasonField()


class ModelPolicyCreateSerializer(StrictSerializer):
    policy_id = AdminIdField()
    profile_id = AdminIdField()
    reason = OptionalReasonField()


class ModelPolicyActivateSerializer(StrictSerializer):
    expected_active_policy_id = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=100,
        default="",
    )
    reason = OptionalReasonField()


class PersonalActivityQuerySerializer(StrictSerializer):
    """The only things a person may say about their own activity listing.

    Notably absent: ``subject``. Core derives it from the authenticated human,
    so it is not a filter the browser gets to choose -- supplying one is how a
    caller would try to read somebody else's activity, and the strict base class
    turns that into a validation error rather than a widened read.
    """

    limit = serializers.IntegerField(required=False, min_value=1, max_value=100, default=25)
    offset = serializers.IntegerField(required=False, min_value=0, default=0)
    since = serializers.DateTimeField(required=False)
    until = serializers.DateTimeField(required=False)
    feature = serializers.CharField(required=False, allow_blank=False, max_length=100)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        since, until = attrs.get("since"), attrs.get("until")
        if since and until and since > until:
            raise serializers.ValidationError({"since": "Must not be later than 'until'."})
        return attrs
