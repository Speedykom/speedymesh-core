import uuid
from django.db import models
from data_product.models import DataProduct
from django.db.models import JSONField
from django.utils import timezone

class DataContract(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_version = models.CharField(max_length=10, default="v3.0.1")
    kind = models.CharField(max_length=20, default="DataContract")
    name = models.CharField(max_length=150, unique=True)
    version = models.CharField(max_length=20)  # Format: major.minor.patch
    description = models.JSONField(default=dict)  # purpose/limitations/usage
    status = models.CharField(max_length=20, choices=[
        ("draft", "Draft"),
        ("active", "Active"),
        ("deprecated", "Deprecated")
    ], default="draft")
    team = models.JSONField(
        default=list,
        help_text="Team members and roles"
    ) # Team & Roles 
    schema = models.JSONField(
        null=False,
        blank=False,
        help_text="ODCS schema objects and properties"
    ) # The schema of the data contract 
    servers = models.JSONField(default=list, blank=True)
    contractCreatedTs = models.DateTimeField(default=timezone.now)
    class Meta:
        db_table = 'datacontract_datacontract'
