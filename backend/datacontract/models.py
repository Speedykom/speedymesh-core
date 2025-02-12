import uuid
from django.db import models
from dataproduct.models import DataProduct
from django.db.models import JSONField

class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_version = models.CharField(max_length=10, default="v3.0.1")
    kind = models.CharField(max_length=20, default="DataContract")
    name = models.CharField(max_length=255)
    version = models.CharField(max_length=20)  # Format: major.minor.patch
    status = models.CharField(max_length=20, choices=[
        ("draft", "Draft"),
        ("active", "Active"),
        ("deprecated", "Deprecated")
    ], default="draft")
    #tenant = models.CharField(max_length=255, blank=True) # not used for now
    domain = models.CharField(max_length=20)  
    data_product = models.ForeignKey(DataProduct, on_delete=models.CASCADE, null=True, blank=True) # Allow null  
    description = models.JSONField(default=dict)  # purpose/limitations/usage
    team = models.JSONField(
        default=list,
        help_text="Team members and roles"
    ) # Team & Roles 
    schema = models.JSONField(
        default=list,
        help_text="ODCS schema objects and properties"
    ) # The schema of the data contract 
    quality = models.JSONField(
        default=list,
        help_text="Data quality metrics"
    )  # Data Quality rules & parameters tightly linked to the schema section
    slaProperties = models.JSONField(
        default=dict,
        help_text="Availability, support hours, response time"
    ) # Service-Level Agreement (SLA)
    servers = models.JSONField(default=list, blank=True)
    contractCreatedTs = models.DateTimeField()
    #pricing = models.JSONField(default=dict, blank=True) # not used for now
    contractUpdatedTs = models.DateTimeField() #not part of the ODCS fields but added for tracking purposes