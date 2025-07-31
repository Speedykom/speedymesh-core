from rest_framework import serializers
from .models import DataProduct, ValidationResult
from .models import AccessToken
from django.utils.timezone import now
from datetime import timedelta
from .models import ExposedDataProduct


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
        fields = ['id', 'owner_id', 'data_product_id', 'data_product_name', 'token_name', 'token_value', 'download_url', 'created_at', 'expires_at']
        read_only_fields = ['id', 'token_value', 'download_url', 'created_at', 'expires_at']

    def validate(self, data):
        lifespan = data.get('expires_at', now() + timedelta(hours=24)) - now()
        if lifespan.total_seconds() <= 0 or lifespan.total_seconds() > 86400:
            raise serializers.ValidationError("lifespan must be between 1 second and 24 hours.")
        return data

class ExposedDataProductSerializer(serializers.ModelSerializer):
    is_expired = serializers.ReadOnlyField()
    is_accessible = serializers.ReadOnlyField()
    
    class Meta:
        model = ExposedDataProduct
        fields = [
            'id', 'owner_id', 'data_product_id', 'data_product_name', 'token_value', 'exposure_name',
            'duration', 'created_at', 'expires_at', 'is_active', 'file_size', 
            'file_name', 'is_expired', 'is_accessible'
        ]
        read_only_fields = [
            'id', 'token_value', 'created_at', 'expires_at', 'file_size', 
            'file_name', 'is_expired', 'is_accessible'
        ]
    
    def validate_duration(self, value):
        if value not in ['30m', '24h', '1w', 'forever']:
            raise serializers.ValidationError("Invalid duration choice.")
        return value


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
