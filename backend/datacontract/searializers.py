from rest_framework import serializers
from .models import DataContract
from dataproduct.seralizers import DataProductSerializer

class DataContractSerializer(serializers.ModelSerializer):
    data_product = DataProductSerializer(read_only = True)
    class Meta:
        model = DataContract
        fields = '__all__'
