import uuid
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0007_merge_20260608_0815"),
    ]

    operations = [
        migrations.CreateModel(
            name="DataspaceTransfer",
            fields=[
                ("provider_pid", models.UUIDField(default=uuid.uuid4, primary_key=True, serialize=False)),
                ("consumer_pid", models.UUIDField(db_index=True)),
                ("agreement_id", models.CharField(db_index=True, max_length=255)),
                ("publication", models.ForeignKey(
                    blank=True,
                    null=True,
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="transfers",
                    to="data_product.dataspacepublication",
                )),
                ("format", models.CharField(max_length=512)),
                ("callback_address", models.URLField(max_length=2048)),
                ("state", models.CharField(
                    choices=[
                        ("REQUESTED", "Requested"),
                        ("STARTED", "Started"),
                        ("SUSPENDED", "Suspended"),
                        ("COMPLETED", "Completed"),
                        ("TERMINATED", "Terminated"),
                    ],
                    default="REQUESTED",
                    max_length=20,
                )),
                ("applied_rules", models.JSONField(default=dict)),
                ("error_code", models.CharField(blank=True, default="", max_length=100)),
                ("error_reasons", models.JSONField(default=list)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"db_table": "dataproduct_dataspacetransfer"},
        ),
    ]
