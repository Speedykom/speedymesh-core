from rest_framework import serializers
from .models import DataProduct, ValidationResult
from .models import AccessToken
from django.utils.timezone import now
from datetime import timedelta
from .models import ExposedDataProduct

from django.utils import timezone

class DataProductSerializer(serializers.ModelSerializer):

    class Meta:
        model = DataProduct
        fields = '__all__'
        extra_kwargs = {
            # still validation for owner_name but not strict
            'owner_name': {'required': False}
        }

class LightweightDataProductSerializer(serializers.ModelSerializer):
    """Serializer for creating lightweight data products with minimal required fields.
    Accepts a data_contract_id to fetch the contract server-side. For backward compatibility,
    an inline data_contract JSON is still accepted but optional.
    """
    data_contract_id = serializers.UUIDField(required=True, help_text="ID of the data contract to associate")
    data_contract = serializers.JSONField(required=False, help_text="Minimal data contract information (optional)")
    # Optional schedule interval for DAG, not a model field
    schedule_interval = serializers.CharField(required=False, allow_blank=True)
    
    class Meta:
        model = DataProduct
        fields = ['name', 'description', 'owner_id', 'owner_name', 'team', 'team_id',
                 'data', 'data_pipeline', 'data_contract_id', 'data_contract', 'tags', 'schedule_interval']
        extra_kwargs = {
            'owner_name': {'required': False},
            'description': {'required': True},
            'data': {'required': True},
            'data_pipeline': {'required': True},
        }
    
    def create(self, validated_data):
        # Extract non-model fields from validated_data (they are not part of DataProduct model)
        schedule_interval = validated_data.pop('schedule_interval', None)
        validated_data.pop('data_contract', None)
        validated_data.pop('data_contract_id', None)
        
        # Set default values for required fields that aren't needed for lightweight products
        validated_data['quality_metrics'] = validated_data.get('quality_metrics', {})
        validated_data['metadata'] = validated_data.get('metadata', {})
        # Persist schedule interval into metadata if provided
        if schedule_interval:
            try:
                if not isinstance(validated_data['metadata'], dict):
                    validated_data['metadata'] = {}
            except KeyError:
                validated_data['metadata'] = {}
            validated_data['metadata']['schedule_interval'] = schedule_interval
        validated_data['usage_guidelines'] = validated_data.get('usage_guidelines', '')
        validated_data['output_ports'] = validated_data.get('output_ports', [])
        validated_data['input_ports'] = validated_data.get('input_ports', {})
        validated_data['discovery_port'] = validated_data.get('discovery_port', {})
        validated_data['consumers'] = validated_data.get('consumers', '')
        validated_data['audit_trail'] = validated_data.get('audit_trail', '')
        validated_data['organization'] = validated_data.get('organization', '')
        validated_data['access_type'] = validated_data.get('access_type', 'Team Only')
        # Domain is required on the model; lightweight flow no longer asks for it -> set to empty string by default
        if 'domain' not in validated_data:
            validated_data['domain'] = ''
        
        # Create the data product
        tags = validated_data.pop('tags', [])
        data_product = DataProduct.objects.create(**validated_data)
        
        # Add tags if provided
        if tags:
            data_product.tags.set(tags)
        
        # Note: Data contract fetching/association is handled in the view after creating the data product
        
        return data_product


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
