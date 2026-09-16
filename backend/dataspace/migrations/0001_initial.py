import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("tenant_mgmt", "0001_initial"),
        ("data_product", "0016_move_dataspace_models_to_dataspace_app"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.CreateModel(
                    name="DataspacePublication",
                    fields=[
                        (
                            "id",
                            models.BigAutoField(
                                auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                            ),
                        ),
                        ("dataspace_id", models.CharField(max_length=255)),
                        ("asset_id", models.UUIDField(default=uuid.uuid4, unique=True)),
                        ("published_at", models.DateTimeField(auto_now_add=True)),
                        (
                            "status",
                            models.CharField(
                                choices=[
                                    ("pending_approval", "Pending Approval"),
                                    ("approved", "Approved"),
                                    ("revoked", "Revoked"),
                                ],
                                default="pending_approval",
                                max_length=20,
                            ),
                        ),
                        ("policy_template_ref", models.CharField(blank=True, default="", max_length=255)),
                        (
                            "policy_content",
                            models.JSONField(
                                blank=True,
                                default=dict,
                                help_text=(
                                    "Full ODRL policy document (JSON-LD). When set, this is returned "
                                    "verbatim by GET /assets/{id}/policy. When empty, a minimal policy "
                                    "is generated from policy_template_ref."
                                ),
                            ),
                        ),
                        (
                            "visibility",
                            models.CharField(
                                choices=[("listed", "Listed"), ("unlisted", "Unlisted")],
                                default="listed",
                                max_length=10,
                            ),
                        ),
                        (
                            "data_product",
                            models.ForeignKey(
                                on_delete=django.db.models.deletion.CASCADE,
                                related_name="publications",
                                to="data_product.dataproduct",
                            ),
                        ),
                        (
                            "published_by",
                            models.ForeignKey(
                                null=True,
                                on_delete=django.db.models.deletion.SET_NULL,
                                to=settings.AUTH_USER_MODEL,
                            ),
                        ),
                        (
                            "sovereign_tenant",
                            models.ForeignKey(
                                blank=True,
                                null=True,
                                on_delete=django.db.models.deletion.SET_NULL,
                                related_name="publications",
                                to="tenant_mgmt.sovereigntenant",
                                help_text=(
                                    "The sovereign tenant (independent DID/VC identity) this "
                                    "publication is attributed to, if any."
                                ),
                            ),
                        ),
                    ],
                    options={
                        "db_table": "dataproduct_dataspacepublication",
                    },
                ),
                migrations.CreateModel(
                    name="DataspaceTransfer",
                    fields=[
                        ("provider_pid", models.UUIDField(default=uuid.uuid4, primary_key=True, serialize=False)),
                        ("agreement_id", models.CharField(db_index=True, max_length=255)),
                        ("consumer_did", models.CharField(max_length=512)),
                        (
                            "data_plane",
                            models.CharField(
                                choices=[
                                    ("HTTP-PULL", "Http Pull"),
                                    ("HTTP-PUSH", "Http Push"),
                                    ("S3", "S3"),
                                    ("FHIR-PUSH", "Fhir Push"),
                                ],
                                max_length=20,
                            ),
                        ),
                        ("target", models.JSONField(default=dict)),
                        ("options", models.JSONField(blank=True, default=dict)),
                        ("idempotency_key", models.UUIDField(blank=True, null=True, unique=True)),
                        (
                            "state",
                            models.CharField(
                                choices=[
                                    ("REQUESTED", "Requested"),
                                    ("PROVISIONING", "Provisioning"),
                                    ("STARTED", "Started"),
                                    ("COMPLETED", "Completed"),
                                    ("FAILED", "Failed"),
                                    ("TERMINATED", "Terminated"),
                                ],
                                default="REQUESTED",
                                max_length=20,
                            ),
                        ),
                        ("applied_rules", models.JSONField(default=dict)),
                        ("bytes_transferred", models.BigIntegerField(blank=True, null=True)),
                        ("error_code", models.CharField(blank=True, default="", max_length=100)),
                        ("error_reason", models.TextField(blank=True, default="")),
                        ("error_occurred_at", models.DateTimeField(blank=True, null=True)),
                        ("started_at", models.DateTimeField(blank=True, null=True)),
                        ("completed_at", models.DateTimeField(blank=True, null=True)),
                        ("created_at", models.DateTimeField(auto_now_add=True)),
                        ("updated_at", models.DateTimeField(auto_now=True)),
                        (
                            "publication",
                            models.ForeignKey(
                                blank=True,
                                null=True,
                                on_delete=django.db.models.deletion.PROTECT,
                                related_name="transfers",
                                to="dataspace.dataspacepublication",
                            ),
                        ),
                    ],
                    options={
                        "db_table": "dataproduct_dataspacetransfer",
                    },
                ),
                migrations.AddConstraint(
                    model_name="dataspacepublication",
                    constraint=models.UniqueConstraint(
                        condition=models.Q(("status", "approved")),
                        fields=("data_product", "dataspace_id"),
                        name="unique_approved_publication_per_dataspace",
                    ),
                ),
            ],
            database_operations=[],
        ),
    ]
