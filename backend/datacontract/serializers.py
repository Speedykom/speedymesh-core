from rest_framework import serializers
from .models import DataContract

class DataContractSerializer(serializers.ModelSerializer):
    class Meta:
        model = DataContract
        fields = '__all__'
