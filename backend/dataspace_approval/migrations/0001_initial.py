import uuid

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    initial = True

    dependencies = [
        ("dataspace", "0002_publication_rejected_and_drafter_identity"),
    ]

    operations = [
        migrations.CreateModel(
            name="PublicationApprovalDecision",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                (
                    "action_type",
                    models.CharField(
                        choices=[("dataspace_publication_approval", "Dataspace Publication Approval")],
                        default="dataspace_publication_approval",
                        max_length=50,
                    ),
                ),
                (
                    "stage",
                    models.CharField(
                        choices=[("team", "Team review"), ("organization", "Organization review")],
                        default="organization",
                        max_length=20,
                    ),
                ),
                (
                    "decision",
                    models.CharField(
                        choices=[("approved", "Approved"), ("rejected", "Rejected")],
                        max_length=20,
                    ),
                ),
                (
                    "reason",
                    models.TextField(
                        blank=True,
                        default="",
                        help_text="Required when rejecting a publication; shown to the drafter.",
                    ),
                ),
                ("publication_asset_id_snapshot", models.UUIDField(blank=True, null=True)),
                (
                    "publication_dataspace_id_snapshot",
                    models.CharField(blank=True, default="", max_length=255),
                ),
                ("decided_by_keycloak_user_id", models.CharField(max_length=255)),
                ("sovereign_tenant_id_snapshot", models.UUIDField()),
                (
                    "sovereign_tenant_org_name_snapshot",
                    models.CharField(blank=True, default="", max_length=255),
                ),
                ("decided_at", models.DateTimeField(auto_now_add=True)),
                (
                    "publication",
                    models.ForeignKey(
                        blank=True,
                        help_text="SET_NULL so deleting a data product keeps the decision record.",
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="approval_decisions",
                        to="dataspace.dataspacepublication",
                    ),
                ),
            ],
            options={
                "ordering": ["-decided_at"],
            },
        ),
    ]
