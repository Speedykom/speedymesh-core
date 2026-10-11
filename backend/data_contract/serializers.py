from rest_framework import serializers

from .agent_access import validate_custom_properties
from .models import DataContract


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
