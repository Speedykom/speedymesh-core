from rest_framework import serializers
from .models import DataProduct, ValidationResult
from .models import AccessToken
from django.utils.timezone import now
from datetime import timedelta


class DataProductSerializer(serializers.ModelSerializer):

    class Meta:
        model = DataProduct
        fields = '__all__'
        extra_kwargs = {
            # still validation for owner_name but not strict
            'owner_name': {'required': False}
        }

class ValidationResultSerializer(serializers.ModelSerializer):
    class Meta:
        model = ValidationResult
        fields = '__all__'

class AccessTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccessToken
        fields = ['id', 'owner_id', 'data_product_id', 'token_name', 'token_value', 'download_url', 'created_at', 'expires_at']
        read_only_fields = ['id', 'token_value', 'download_url', 'created_at', 'expires_at']

    def validate(self, data):
        lifespan = data.get('expires_at', now() + timedelta(hours=24)) - now()
        if lifespan.total_seconds() <= 0 or lifespan.total_seconds() > 86400:
            raise serializers.ValidationError("lifespan must be between 1 second and 24 hours.")
        return data
