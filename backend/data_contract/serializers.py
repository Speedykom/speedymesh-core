import uuid

from rest_framework import serializers

from .agent_access import validate_custom_properties
from .models import DataContract
from .quality import QualityRuleValidationError, assign_rule_ids, validate_unique_rule_names


class DataContractSerializer(serializers.ModelSerializer):
    customProperties = serializers.JSONField(source="custom_properties", required=False)

    # Commented out for now, may be used when adding the DataProduct field to the data contract
    # data_product = DataProductSerializer(read_only=True)
    class Meta:
        model = DataContract
        exclude = ("custom_properties",)

    def validate_customProperties(self, value: object) -> object:
        try:
            validate_custom_properties(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return value

    def validate_schema(self, value):
        if self.instance is not None and value == self.instance.schema:
            return value
        try:
            validate_unique_rule_names(value)
        except QualityRuleValidationError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if "schema" not in attrs:
            return attrs
        if self.instance is not None and attrs["schema"] == self.instance.schema:
            return attrs

        contract_id = self.instance.id if self.instance is not None else uuid.uuid4()
        try:
            attrs["schema"] = assign_rule_ids(
                attrs["schema"],
                contract_id,
                existing_schema=self.instance.schema if self.instance is not None else None,
            )
        except QualityRuleValidationError as exc:
            raise serializers.ValidationError({"schema": str(exc)}) from exc

        if self.instance is None:
            attrs["id"] = contract_id
        return attrs
