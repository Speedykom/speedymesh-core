import uuid
from django.db import models
from dataproduct.models import DataProduct
from django.db.models import JSONField

class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    team = models.CharField(max_length=255, null = True)
    description = models.TextField()
    owner_id = models.UUIDField()  # This stores the Keycloak User ID (UUID from Keycloak)
    owner_name = models.CharField(max_length=255, null=True, blank=True)  # Optional field to store owner's name (from Keycloak)
    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE, null=True, blank=True)  # Allow null
    terms_conditions = models.TextField()
    creation_date = models.DateField()
    last_update = models.DateField()
    schema = models.JSONField(default=list)  # JSON field as array of objects for schema columns
    version = models.CharField(max_length=255)  
    service_level_objectives = models.JSONField() 
    quality_attributes = models.JSONField()
    consumers = models.JSONField(null=True, blank=True, default=list)  # Supports NULL values
