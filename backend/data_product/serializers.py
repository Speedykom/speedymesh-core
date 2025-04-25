from rest_framework import serializers
from .models import DataProduct, ValidationResult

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