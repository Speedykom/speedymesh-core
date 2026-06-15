from rest_framework import serializers
from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    """Serializer for AuditLog model with read-only fields"""
    
    class Meta:
        model = AuditLog
        fields = [
            'id',
            'event_type',
            'user_id',
            'timestamp',
            'resource_type',
            'resource_id',
            'metadata',
            'source_event_id',
            'created_at'
        ]
        read_only_fields = fields  # All fields are read-only for audit logs


class AuditLogListSerializer(serializers.ModelSerializer):
    """Simplified serializer for list views to improve performance"""
    
    class Meta:
        model = AuditLog
        fields = [
            'id',
            'event_type',
            'user_id',
            'timestamp',
            'resource_type',
            'resource_id',
            'source_event_id'
        ]
        read_only_fields = fields


class AuditLogExportSerializer(serializers.ModelSerializer):
    """Serializer for CSV/JSON export with formatted fields"""
    
    event_type_display = serializers.CharField(source='get_event_type_display', read_only=True)
    resource_type_display = serializers.CharField(source='get_resource_type_display', read_only=True)
    timestamp_formatted = serializers.DateTimeField(source='timestamp', format='%Y-%m-%d %H:%M:%S', read_only=True)
    
    class Meta:
        model = AuditLog
        fields = [
            'id',
            'event_type',
            'event_type_display',
            'user_id',
            'timestamp',
            'timestamp_formatted',
            'resource_type',
            'resource_type_display',
            'resource_id',
            'source_event_id',
            'metadata'
        ]
        read_only_fields = fields
