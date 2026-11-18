from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("tenant_mgmt", "0002_sovereigntenant_keycloak_group_id"),
    ]

    operations = [
        migrations.AddField(
            model_name="sovereigntenant",
            name="did_tier",
            field=models.CharField(
                choices=[("own_domain", "Own domain"), ("fallback", "Fallback (not portable)")],
                default="fallback",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="sovereigntenant",
            name="did_domain",
            field=models.CharField(
                blank=True,
                default="",
                help_text="The domain the organization controls and points at the host; empty on the fallback tier.",
                max_length=253,
            ),
        ),
    ]
