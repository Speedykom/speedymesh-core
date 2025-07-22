from django.db import models
from django.db.models import JSONField
import uuid

from tag.models import Tag

from datetime import timedelta




class DataProduct(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=255)
    description = models.TextField()
    owner_id = models.UUIDField(default=uuid.uuid4, editable=False)
    owner_name = models.CharField(max_length=255)
    creation_date = models.DateField(auto_now_add=True)
    last_update = models.DateField(auto_now=True)
    data = JSONField()
    quality_metrics = JSONField()
    metadata = JSONField()
    usage_guidelines = models.TextField()
    output_ports = JSONField(default=list)
    input_ports = JSONField()
    discovery_port = JSONField()
    consumers = models.TextField()
    data_pipeline = models.TextField()
    audit_trail = models.TextField()
    organization = models.TextField()
    team = models.TextField(null=True, blank=True)
    domain = models.TextField()
    team_id = models.TextField(null=True, blank=True)
    access_type = models.TextField()
    tags = models.ManyToManyField(
        Tag, 
        related_name='data_products', 
        blank=True,
        help_text="Tags associated with the data product."
    )
    class Meta:
        db_table = 'dataproduct_dataproduct'

class ValidationResult(models.Model):
    id = models.CharField(max_length=100,primary_key=True)
    data_contract = models.ForeignKey('data_contract.DataContract', on_delete=models.CASCADE)
    data_product = models.ForeignKey('DataProduct', on_delete=models.CASCADE)
    data_contract_version = models.CharField(max_length=50)
    timestamp_start = models.DateTimeField()
    timestamp_end = models.DateTimeField()
    result = models.CharField(max_length=50) 
    checks = models.JSONField(default=list)
    details = models.JSONField(default=dict, blank=True)  # Flexible field for extra validation metadata

    class Meta:
        db_table = 'dataproduct_validationresult'

    def __str__(self):
        return f"ValidationResult(run_id={self.id}, result={self.result})"

class AccessToken(models.Model):
    owner_id = models.UUIDField()
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    data_product_id = models.UUIDField(null=True, blank=True)
    token_name = models.CharField(max_length=255, blank=True, null=True, unique=True)
    token_value = models.TextField()
    download_url = models.URLField(max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    def save(self, *args, **kwargs):
        if not self.expires_at:
            from django.utils.timezone import now
            if not self.created_at:
                self.created_at = now()
            self.expires_at = self.created_at + timedelta(hours=24)
        super().save(*args, **kwargs)

    def is_expired(self):
        from django.utils.timezone import now
        return now() > self.expires_at

