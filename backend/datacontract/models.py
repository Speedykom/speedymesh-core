import uuid
from django.db import models
from dataproduct.models import DataProduct

class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    description = models.TextField(null=True, blank=True)
    owner_id = models.UUIDField(null=True, blank=True)
    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE, null=True, blank=True)
    terms_conditions = models.TextField(null=True, blank=True)
    creation_date = models.DateField(null=True, blank=True)
    last_update = models.DateField(null=True, blank=True)
    schema = models.JSONField(null=True, blank=True)
    version = models.CharField(max_length=255)
    service_level_objectives = models.JSONField(null=True, blank=True)
    quality_attributes = models.JSONField(null=True, blank=True)
