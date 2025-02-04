from rest_framework import serializers
from .models import DataProduct

class DataProductSerializer(serializers.ModelSerializer):

    class Meta:
        model = DataProduct
        fields = '__all__'
        extra_kwargs = {
            # still validation for owner_name but not strict
            'owner_name': {'required': False}
        }
