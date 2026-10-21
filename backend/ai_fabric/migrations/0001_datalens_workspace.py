import uuid

from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="DataLensWorkspace",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("deployment_id", models.CharField(max_length=128)),
                ("identity_issuer", models.CharField(max_length=512)),
                ("subject", models.CharField(max_length=255)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={
                "db_table": "ai_fabric_datalens_workspace",
            },
        ),
        migrations.AddConstraint(
            model_name="datalensworkspace",
            constraint=models.UniqueConstraint(
                fields=("deployment_id", "identity_issuer", "subject"),
                name="uniq_datalens_workspace_owner",
            ),
        ),
        migrations.AddConstraint(
            model_name="datalensworkspace",
            constraint=models.CheckConstraint(
                check=models.Q(("deployment_id__gt", ""), ("identity_issuer__gt", ""), ("subject__gt", "")),
                name="datalens_workspace_owner_not_empty",
            ),
        ),
    ]
