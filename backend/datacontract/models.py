from django.db import models
from django.contrib.postgres.fields import JSONField
from dataproduct.models import DataProduct  

class ServiceLevelObjectives(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    contract = models.ForeignKey('DataContract', on_delete=models.CASCADE, related_name='service_level_objectives')
    availability = models.TextField()
    retention = models.TextField()
    latency = models.TextField()
    freshness = models.TextField()
    frequency = models.TextField()
    backup = models.TextField()

class QualityAttributes(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    contract = models.ForeignKey('DataContract', on_delete=models.CASCADE, related_name='quality_attributes')
    attribute = models.TextField()
    criteria = models.TextField()

class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    name = models.CharField(max_length=255)
    description = models.TextField()
    owner_id = models.UUIDField()
    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE)
    terms_conditions = models.TextField()
    billing_details = models.TextField()
    creation_date = models.DateField()
    last_update = models.DateField()
    data = JSONField()  

