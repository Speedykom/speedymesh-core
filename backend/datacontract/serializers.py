from rest_framework import serializers
from .models import DataContract
from dataproduct.models import DataProduct
from dataproduct.serializers import DataProductSerializer

class DataContractSerializer(serializers.ModelSerializer):
    data_product = DataProductSerializer(read_only=True)
    class Meta:
        model = DataContract
        fields = '__all__'
