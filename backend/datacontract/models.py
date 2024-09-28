from django.db import models
from django.db.models import JSONField
from dataproduct.models import DataProduct  

class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    name = models.CharField(max_length=255)
    team = models.CharField(max_length=255, null = True)
    description = models.TextField()
    owner_id = models.UUIDField()
    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE, null=True, blank=True)  # Allow null
    terms_conditions = models.TextField()
    creation_date = models.DateField()
    last_update = models.DateField()
    schema = models.JSONField()  
    version = models.CharField(max_length=255)  
    service_level_objectives = models.JSONField() 
    quality_attributes = models.JSONField()
