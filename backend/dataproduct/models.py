from django.db import models
from django.contrib.postgres.fields import JSONField

class QualityMetrics(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    product_id = models.UUIDField()
    accuracy = models.DecimalField(max_digits=5, decimal_places=2)
    completeness = models.DecimalField(max_digits=5, decimal_places=2)
    timeliness = models.DecimalField(max_digits=5, decimal_places=2)

class DataProduct(models.Model):
    id = models.UUIDField(primary_key=True, editable=False)
    name = models.CharField(max_length=255)
    description = models.TextField()
    owner_id = models.UUIDField()
    creation_date = models.DateField()
    last_update = models.DateField()
    data = JSONField()  
    quality_metrics = models.OneToOneField(QualityMetrics, on_delete=models.CASCADE)
    metadata = JSONField()  
    usage_guidelines = models.TextField()
    output_ports = models.TextField()
    input_ports = models.TextField()
    consumers = models.TextField()
    data_pipeline = models.TextField()
