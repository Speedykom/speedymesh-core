from rest_framework import serializers
from .models import DataContract
from data_product.models import DataProduct
from data_product.serializers import DataProductSerializer

class DataContractSerializer(serializers.ModelSerializer):
    #Commented out for now, may be used when adding the DataProduct field to the data contract
    #data_product = DataProductSerializer(read_only=True)
    class Meta:
        model = DataContract
        fields = '__all__'
