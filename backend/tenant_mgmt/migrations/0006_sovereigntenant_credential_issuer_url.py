from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("tenant_mgmt", "0005_unique_sovereign_tenant_keycloak_group_id"),
    ]

    operations = [
        migrations.AddField(
            model_name="sovereigntenant",
            name="credential_issuer_url",
            field=models.CharField(blank=True, default="", max_length=500),
        ),
    ]
