from rest_framework import serializers
from .models import DataProduct

class DataProductSerializer(serializers.ModelSerializer):
    team = serializers.CharField(required=False)
    team_id = serializers.CharField(required=False)

    class Meta:
        model = DataProduct
        fields = '__all__'
