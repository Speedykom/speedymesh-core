from django.db import models
from django.db.models import JSONField
from django.contrib.postgres.indexes import GinIndex
from django.core.exceptions import ValidationError
from django.conf import settings
from domain.models import Domain
import uuid

from tag.models import Tag

from datetime import timedelta
from django.utils.timezone import now
from typing import Optional



# ODCS dataProduct model
class DataProduct(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    api_version = models.CharField(max_length=20, default="v1.0.0")
    kind = models.CharField(max_length=40, default="DataProduct")
    name = models.CharField(max_length=255, unique=True)
    version = models.CharField(max_length=20, default="1.0.0")
    description = JSONField(default=dict)   # purpose/limitations/usage
    creation_date = models.DateField(auto_now_add=True)
    last_update = models.DateField(auto_now=True)
    output_ports = JSONField(default=list)
    input_ports = JSONField()
    consumers = models.TextField()
    data_pipeline = models.TextField()
    organization = models.TextField()
    team = JSONField(default=dict)
    domain = models.ForeignKey(Domain, on_delete=models.SET_NULL, null=True, blank=True, related_name="data_products")
    access_type = models.TextField()
    enable_preview = models.BooleanField(default=False)
    metadata = JSONField(default=dict)
    is_published_to_dataspace = models.BooleanField(
        default=False,
        help_text="Set to True when the product is published to a Dataspace.",
    )
    tags = models.ManyToManyField(
        Tag, 
        related_name='data_products', 
        blank=True,
        help_text="Tags associated with the data product."
    )
    class Meta:
        db_table = 'dataproduct_dataproduct'
        indexes = [GinIndex(fields=['team'], name='dataprod_team_gin')]
    
    @property
    def owner_id(self) -> str:
        team = self.team or {}
        for m in (team.get("members") or []):
            if (m or {}).get("role") == "owner" and m.get("id"):
                return str(m["id"])
        raise ValidationError("team.members must contain exactly one owner with an 'id'.")

    @property
    def owner_name(self) -> str:
        team = self.team or {}
        for m in (team.get("members") or []):
            if (m or {}).get("role") == "owner":
                name = (m or {}).get("name")
                if name:
                    return str(name)
                break
        raise ValidationError("team.members must contain an owner with a non-empty 'name'.")
    
    @property
    def team_id(self) -> str:
        team_id = (self.team or {}).get("id")
        if team_id:
            return str(team_id)
        raise ValidationError("team.id must be set.")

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



class ExposedDataProduct(models.Model):
    """
    model for exposed data products
    """
    DURATION_CHOICES = [
        ('30m', '30 minutes'),
        ('24h', '24 hours'),
        ('1w', '1 week'),
        ('forever', 'Forever'),
    ]
    
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner_id = models.UUIDField()
    data_product_id = models.UUIDField()
    data_product_name = models.CharField(max_length=255, blank=True, null=True)
    token_value = models.CharField(max_length=64, unique=True)
    exposure_name = models.CharField(max_length=255, blank=True, null=True)
    duration = models.CharField(max_length=10, choices=DURATION_CHOICES, default='24h')
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    
    file_size = models.BigIntegerField(null=True, blank=True)  # bytes please convert to kb/mb in frontend
    file_name = models.CharField(max_length=255, blank=True, null=True)
    
    class Meta:
        db_table = 'exposed_data_products'
        unique_together = ['data_product_id', 'is_active']
    
    def save(self, *args, **kwargs):
        if not self.expires_at and self.duration != 'forever':
            duration_mapping = {
                '30m': timedelta(minutes=30),
                '24h': timedelta(hours=24),
                '1w': timedelta(weeks=1),
            }
            if not self.created_at:
                self.created_at = now()
            self.expires_at = self.created_at + duration_mapping[self.duration]
        super().save(*args, **kwargs)
    
    def is_expired(self):
        if self.duration == 'forever':
            return False
        return now() > self.expires_at if self.expires_at else False
    
    def is_accessible(self):
        return self.is_active and not self.is_expired()


class DataspacePublication(models.Model):
    class Status(models.TextChoices):
        PENDING_APPROVAL = "pending_approval", "Pending Approval"
        APPROVED = "approved", "Approved"
        REVOKED = "revoked", "Revoked"

    class Visibility(models.TextChoices):
        LISTED = "listed", "Listed"
        UNLISTED = "unlisted", "Unlisted"

    data_product = models.ForeignKey(
        DataProduct, on_delete=models.CASCADE, related_name="publications"
    )
    dataspace_id = models.CharField(max_length=255)
    asset_id = models.UUIDField(default=uuid.uuid4, unique=True)
    published_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True
    )
    published_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING_APPROVAL
    )
    policy_template_ref = models.CharField(max_length=255, blank=True, default="")
    policy_content = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            "Full ODRL policy document (JSON-LD). When set, this is returned verbatim "
            "by GET /assets/{id}/policy. When empty, a minimal policy is generated from "
            "policy_template_ref."
        ),
    )
    visibility = models.CharField(
        max_length=10, choices=Visibility.choices, default=Visibility.LISTED
    )

    class Meta:
        db_table = "dataproduct_dataspacepublication"
        constraints = [
            models.UniqueConstraint(
                fields=["data_product", "dataspace_id"],
                condition=models.Q(status="approved"),
                name="unique_approved_publication_per_dataspace",
            )
        ]

    def __str__(self):
        return f"{self.data_product} -> {self.dataspace_id} ({self.status})"


class DataspaceTransfer(models.Model):
    class State(models.TextChoices):
        REQUESTED  = "REQUESTED"
        STARTED    = "STARTED"
        SUSPENDED  = "SUSPENDED"
        COMPLETED  = "COMPLETED"
        TERMINATED = "TERMINATED"

    provider_pid     = models.UUIDField(primary_key=True, default=uuid.uuid4)
    consumer_pid     = models.UUIDField(db_index=True)
    agreement_id     = models.CharField(max_length=255, db_index=True)
    publication      = models.ForeignKey(
        DataspacePublication, on_delete=models.PROTECT,
        null=True, blank=True, related_name="transfers",
    )
    format           = models.CharField(max_length=512)
    callback_address = models.URLField(max_length=2048)
    state            = models.CharField(
        max_length=20, choices=State.choices, default=State.REQUESTED,
    )
    applied_rules    = models.JSONField(default=dict)
    error_code       = models.CharField(max_length=100, blank=True, default="")
    error_reasons    = models.JSONField(default=list)
    created_at       = models.DateTimeField(auto_now_add=True)
    updated_at       = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "dataproduct_dataspacetransfer"
        constraints = [
            models.UniqueConstraint(
                fields=["consumer_pid"],
                condition=~models.Q(state__in=["COMPLETED", "TERMINATED"]),
                name="unique_active_consumer_pid",
            )
        ]
