from rest_framework import serializers


class ProductDecisionRequestSerializer(serializers.Serializer):
    grant_id = serializers.UUIDField()
    product_ids = serializers.ListField(
        child=serializers.UUIDField(),
        allow_empty=True,
        max_length=64,
    )

    def validate(self, attrs):
        if set(self.initial_data) != {"grant_id", "product_ids"}:
            raise serializers.ValidationError("Request fields are invalid.")
        product_ids = attrs["product_ids"]
        if len(set(product_ids)) != len(product_ids):
            raise serializers.ValidationError({"product_ids": "Product ids must be unique."})
        return attrs
