from rest_framework import serializers
from .models import DataContract

class DataContractSerializer(serializers.ModelSerializer):
    class Meta:
        model = DataContract
        fields = '__all__'
        extra_kwargs = {
            'description': {'required': False},
            'owner_id': {'required': False},
            'data_product': {'required': False},
            'terms_conditions': {'required': False},
            'creation_date': {'required': False},
            'last_update': {'required': False},
            'schema': {'required': False},
            'service_level_objectives': {'required': False},
            'quality_attributes': {'required': False},
        }
