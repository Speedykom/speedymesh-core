from rest_framework import serializers
from django.core.exceptions import ValidationError
from .models import DataProduct, ValidationResult
from .models import AccessToken
from django.utils.timezone import now
from datetime import timedelta
from .models import ExposedDataProduct
from domain.models import Domain
from django.utils import timezone
from tag.models import Tag

class DataProductSerializer(serializers.ModelSerializer):
    tags = serializers.PrimaryKeyRelatedField(
        queryset=Tag.objects.all(), many=True, required=False
    )

    class Meta:
        model = DataProduct
        fields = '__all__'
        read_only_fields = (
            "id",
            "api_version",
            "kind",
            "creation_date",
        )
        extra_kwargs = {
        }
        
    def validate_team(self, value):
        team = value or {}
        members = team.get("members") or []
        owners = [m for m in members if (m or {}).get("role") == "owner"]
        if len(owners) != 1:
            raise serializers.ValidationError("team.members must contain exactly one member with role='owner'.")
        if not owners[0].get("id"):
            raise serializers.ValidationError("owner member must include an 'id'.")
        return value

class LightweightDataProductSerializer(serializers.ModelSerializer):
    """Serializer for creating lightweight data products with minimal required fields.
    Accepts a data_contract_id to fetch the contract server-side. For backward compatibility,
    an inline data_contract JSON is still accepted but optional.
    """

    schedule_interval = serializers.CharField(required=False, allow_blank=True)

    tags = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=Tag.objects.all(),
        required=False,
    )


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
            "metadata",
            "output_ports",
            "input_ports",
            "consumers",
            "organization",
            "domain",
            "schedule_date",
            "schedule_interval",
        ]
        read_only_fields = ("id", "api_version", "kind", "creation_date")

    
    def create(self, validated_data):
        # Extract non-model fields from validated_data (they are not part of DataProduct model)
        schedule_interval = validated_data.pop('schedule_interval', None)
        
        # Set default values for required fields that aren't needed for lightweight products
        validated_data['metadata'] = validated_data.get('metadata', {})
        tags = validated_data.pop("tags", [])
        # Persist schedule interval into metadata if provided
        if schedule_interval:
            try:
                if not isinstance(validated_data['metadata'], dict):
                    validated_data['metadata'] = {}
            except KeyError:
                validated_data['metadata'] = {}
            validated_data['metadata']['schedule_interval'] = schedule_interval
        validated_data['output_ports'] = validated_data.get('output_ports', [])
        validated_data['input_ports'] = validated_data.get('input_ports', {})
        validated_data['consumers'] = validated_data.get('consumers', '')
        validated_data['organization'] = validated_data.get('organization', '')
        validated_data.setdefault("access_type", "public")
        # Create the data product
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
