from datetime import timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.timezone import now
from rest_framework import serializers

from data_contract.models import DataContractVersion
from data_contract.quality import public_dimension_summary
from tag.models import Tag

from . import conformity, pipeline_links
from .access_types import ACCESS_TYPES, DEFAULT_ACCESS_TYPE, merged_access_error
from .models import (
    LATEST_VALIDATION_FIELDS,
    AccessToken,
    DataProduct,
    ExposedDataProduct,
    ValidationResult,
    with_latest_validation,
)
from .output_ports import odps_output_ports


class AccessTypeField(serializers.ChoiceField):
    """Exactly `private`, `teamonly` or `public`: no other string, case or blank (SPEED-1441).

    A missing value on create is stored as private, never blank. On a partial
    update DRF skips the default, so a missing value leaves the product as it is.
    """

    default_error_messages = {"invalid_choice": f"Access type must be one of: {', '.join(ACCESS_TYPES)}."}

    def __init__(self, **kwargs):
        super().__init__(choices=ACCESS_TYPES, default=DEFAULT_ACCESS_TYPE, **kwargs)


class MergedAccessCapMixin:
    """Refuses an access type wider than the narrowest product the data pipeline was merged from.

    Runs on create and on every edit that changes `access_type` or
    `data_pipeline`: a product widened afterwards, or pointed at a merge, is
    checked the same way as one created over it. An edit that changes neither is
    not held to the ceiling, so a product that is already wider (public cannot
    be narrowed) stays editable.

    The caller's id comes from the view, through the serializer context, and
    never from the payload. A view that writes products without passing it
    fails here rather than skipping the check. On an edit the product's own
    owner is checked as well, because the pipeline it runs is the owner's.
    """

    def _validate_pipeline(self, attrs, stored):
        """The pipeline a product names must be one of its owner's, and not another product's."""
        if "data_pipeline" not in attrs:
            return
        name = attrs["data_pipeline"]
        if stored is not None and name == stored.data_pipeline:
            return
        owner_id = stored.owner_id if stored is not None else self.context["owner_id"]
        found = pipeline_links.lookup(owner_id, name, exclude_product=stored)
        if found.code == pipeline_links.TAKEN:
            message = f"The pipeline '{name}' already belongs to the data product '{found.taken_by}'."
        elif found.code not in (pipeline_links.OK, pipeline_links.UNLINKED):
            message = f"You have no pipeline named '{name}'."
        else:
            # The link is set from the owner the request was checked against, which a product
            # whose owner row could not be found at creation does not have yet.
            attrs["pipeline"] = found.pipeline
            return
        raise serializers.ValidationError({"data_pipeline": [message]})

    def validate(self, attrs):
        attrs = super().validate(attrs)
        stored = self.instance
        name = attrs.get("data_pipeline", stored.data_pipeline if stored else None)
        self._validate_pipeline(attrs, stored)
        self._validate_cap(attrs, stored, name)
        # The name is how the API says which pipeline; the model stores the link.
        attrs.pop("data_pipeline", None)
        return attrs

    def _validate_cap(self, attrs, stored, data_pipeline):
        access_type = attrs.get("access_type", stored.access_type if stored else DEFAULT_ACCESS_TYPE)
        if stored is not None and (access_type, data_pipeline) == (stored.access_type, stored.data_pipeline):
            return
        owner_ids = [self.context["owner_id"]]
        if stored is not None:
            try:
                owner_ids.append(stored.owner_key())
            except DjangoValidationError:
                pass
        for owner_id in owner_ids:
            error = merged_access_error(owner_id, data_pipeline, access_type)
            if error:
                raise serializers.ValidationError({"access_type": [error]})


class PinnedDataContractVersionSerializer(serializers.ModelSerializer):
    class Meta:
        model = DataContractVersion
        fields = ["id", "version"]


class PinnedDataContractFields(serializers.Serializer):
    """The data contract version and the ODPS output port, read-only: both come from the data contract link."""

    data_contract = serializers.UUIDField(source="data_contract_version.data_contract_id", read_only=True, default=None)
    data_contract_version = PinnedDataContractVersionSerializer(read_only=True)
    output_ports = serializers.SerializerMethodField()

    def get_output_ports(self, data_product):
        return odps_output_ports(data_product)


class DataProductSerializer(MergedAccessCapMixin, PinnedDataContractFields, serializers.ModelSerializer):
    access_type = AccessTypeField()
    tags = serializers.PrimaryKeyRelatedField(queryset=Tag.objects.all(), many=True, required=False)
    # `domain` stays the raw FK id (existing create/update callers send that
    # id); this adds the human-readable name for display without touching
    # the writable field's contract.
    domain_name = serializers.CharField(source="domain.name", read_only=True, default=None)
    # The conformity badge, with its evidence only for the product's team:
    # context "conformity_viewer" is the requesting user's id.
    conformity = serializers.SerializerMethodField()
    # Built from the linked Team and owner rows; read-only.
    team = serializers.SerializerMethodField()
    # The name of the pipeline the product is built on; the model stores the link to it.
    data_pipeline = serializers.CharField(allow_blank=True)

    def get_team(self, obj):
        return obj.team_snapshot

    class Meta:
        model = DataProduct
        fields = [
            "id",
            "api_version",
            "kind",
            "name",
            "version",
            "description",
            "creation_date",
            "created_at",
            "last_update",
            "output_ports",
            "data_contract",
            "data_contract_version",
            "input_ports",
            "consumers",
            "data_pipeline",
            "organization",
            "team",
            "domain",
            "domain_name",
            "access_type",
            "enable_preview",
            "metadata",
            "tags",
            "conformity",
        ]

        # team and organization carry ownership

        read_only_fields = (
            "id",
            "conformity",
            "api_version",
            "kind",
            "creation_date",
            "created_at",
            "organization",
        )
        extra_kwargs = {}

    def get_conformity(self, obj):
        return conformity.for_viewer(obj, self.context.get("conformity_viewer"))


class CatalogDataProductSerializer(serializers.ModelSerializer):
    """Minimal serializer for the public catalog — omits sensitive pipeline/port/consumer fields."""

    tags = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    match_reason = serializers.SerializerMethodField()
    team = serializers.SerializerMethodField()
    conformity = serializers.SerializerMethodField()
    latest_validation = serializers.SerializerMethodField()

    class Meta:
        model = DataProduct
        fields = [
            "id",
            "name",
            "version",
            "description",
            "creation_date",
            "last_update",
            "domain",
            "access_type",
            "enable_preview",
            "team",
            "tags",
            "match_reason",
            "conformity",
            "latest_validation",
        ]

    def get_latest_validation(self, obj):
        """The latest validation run's status and compliance, or None when the
        product was never validated (RFC 0007: it stays listed, and says so).

        Read from with_latest_validation's annotations when the list query has
        them, so a page of cards does not cost a query per card.
        """
        if not hasattr(obj, "latest_result"):
            obj = with_latest_validation(DataProduct.objects.filter(pk=obj.pk)).first()
        if obj is None or obj.latest_result is None:
            return None
        return {field: getattr(obj, f"latest_{field}") for field in LATEST_VALIDATION_FIELDS}

    def get_conformity(self, obj):
        """The badge alone: the evidence names the connection and the server."""
        return conformity.for_viewer(obj, None)

    def get_match_reason(self, obj):
        """Only set (by `_rank_by_relevance`) when ?recommended=true was requested."""
        return getattr(obj, "match_reason", None)

    def get_team(self, obj):
        """Project the team blob down to what a discovery card needs.

        The raw `team` field is `{"id","name","members":[{"id","name","role"}]}`,
        where each member's "id" is their Keycloak subject id. A public catalog
        card only shows the owning team's name and the owner's display name —
        it must never leak the full member roster or any subject id.
        """
        team = obj.team_snapshot
        members = team.get("members") or []
        owner = next((m for m in members if m.get("role") == "owner"), None)
        return {
            "name": team.get("name") or "",
            "members": [{"name": owner.get("name") or "", "role": "owner"}] if owner else [],
        }


class LightweightDataProductSerializer(MergedAccessCapMixin, PinnedDataContractFields, serializers.ModelSerializer):
    """Serializer for creating lightweight data products with minimal required fields.
    Accepts a data_contract_id to fetch the contract server-side. For backward compatibility,
    an inline data_contract JSON is still accepted but optional.
    """

    access_type = AccessTypeField()
    tags = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=Tag.objects.all(),
        required=False,
    )
    schedule_interval = serializers.CharField(
        required=False,
        write_only=True,
        allow_blank=True,
    )
    # Built from the linked Team and owner rows; the create view sets the stored team itself.
    team = serializers.SerializerMethodField()
    data_pipeline = serializers.CharField(allow_blank=True)

    def get_team(self, obj):
        return obj.team_snapshot

    class Meta:
        model = DataProduct
        fields = [
            "id",
            "name",
            "version",
            "description",
            "team",
            "tags",
            "data_pipeline",
            "access_type",
            "enable_preview",
            "creation_date",
            "last_update",
            "output_ports",
            "data_contract",
            "data_contract_version",
            "input_ports",
            "consumers",
            "organization",
            "domain",
            "metadata",
            "schedule_interval",
        ]
        read_only_fields = ("id", "api_version", "kind", "creation_date")
        extra_kwargs = {
            "input_ports": {"required": False},
            "consumers": {"required": False, "allow_blank": True},
        }

    def create(self, validated_data):
        schedule_interval = validated_data.pop("schedule_interval", None)
        validated_data.setdefault("input_ports", [])
        validated_data.setdefault("consumers", "")
        metadata = {}
        if schedule_interval:
            metadata["schedule_interval"] = schedule_interval
        validated_data["metadata"] = metadata
        return super().create(validated_data)


class ValidationResultSerializer(serializers.ModelSerializer):
    detailLevel = serializers.SerializerMethodField()

    class Meta:
        model = ValidationResult
        fields = "__all__"

    def get_detailLevel(self, obj):
        return "full"


class ValidationResultSummarySerializer(serializers.ModelSerializer):
    detailLevel = serializers.SerializerMethodField()
    summary = serializers.SerializerMethodField()

    class Meta:
        model = ValidationResult
        fields = [
            "id",
            "result",
            "timestamp_start",
            "timestamp_end",
            "data_contract_version",
            "data_contract",
            "summary",
            "compliance_score",
            "passed_checks",
            "ran_checks",
            "not_run_checks",
            "detailLevel",
        ]

    def get_detailLevel(self, obj):
        return "summary"

    def get_summary(self, obj):
        return public_dimension_summary(obj.summary)


class AccessTokenSerializer(serializers.ModelSerializer):
    """Used only for the create() response — this is the one place token_value
    is returned, since it is not retrievable afterwards (write-once)."""

    class Meta:
        model = AccessToken
        fields = [
            "id",
            "owner_id",
            "data_product_id",
            "token_name",
            "token_value",
            "download_url",
            "created_at",
            "expires_at",
        ]
        read_only_fields = [
            "id",
            "owner_id",
            "data_product_id",
            "token_value",
            "download_url",
            "created_at",
            "expires_at",
        ]

    def validate(self, data):
        lifespan = data.get("expires_at", now() + timedelta(hours=24)) - now()
        if lifespan.total_seconds() <= 0 or lifespan.total_seconds() > 86400:
            raise serializers.ValidationError("lifespan must be between 1 second and 24 hours.")
        return data


class AccessTokenListSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccessToken
        fields = ["id", "owner_id", "data_product_id", "token_name", "download_url", "created_at", "expires_at"]
        read_only_fields = fields


class ExposedDataProductSerializer(serializers.ModelSerializer):
    """Used only for the create() response — token_value is write-once."""

    is_expired = serializers.ReadOnlyField()
    is_accessible = serializers.ReadOnlyField()

    class Meta:
        model = ExposedDataProduct
        fields = [
            "id",
            "owner_id",
            "data_product_id",
            "data_product_name",
            "token_value",
            "exposure_name",
            "duration",
            "created_at",
            "expires_at",
            "is_active",
            "file_size",
            "file_name",
            "is_expired",
            "is_accessible",
        ]
        read_only_fields = [
            "id",
            "owner_id",
            "data_product_id",
            "token_value",
            "created_at",
            "expires_at",
            "file_size",
            "file_name",
            "is_expired",
            "is_accessible",
        ]

    def validate_duration(self, value):
        if value not in ["30m", "24h", "1w", "forever"]:
            raise serializers.ValidationError("Invalid duration choice.")
        return value


class ExposedDataProductListSerializer(serializers.ModelSerializer):
    is_expired = serializers.ReadOnlyField()
    is_accessible = serializers.ReadOnlyField()

    class Meta:
        model = ExposedDataProduct
        fields = [
            "id",
            "owner_id",
            "data_product_id",
            "data_product_name",
            "exposure_name",
            "duration",
            "created_at",
            "expires_at",
            "is_active",
            "file_size",
            "file_name",
            "is_expired",
            "is_accessible",
        ]
        read_only_fields = fields


class FileMetadataSerializer(serializers.Serializer):
    file_name = serializers.CharField()
    file_size = serializers.IntegerField()
    data_product_name = serializers.CharField()
    format = serializers.CharField()
    created_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField(allow_null=True)
    duration = serializers.CharField()
    is_expired = serializers.BooleanField()
    download_urls = serializers.DictField()
