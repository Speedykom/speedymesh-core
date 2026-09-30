from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("tenant_mgmt", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="sovereigntenant",
            name="keycloak_group_id",
            field=models.CharField(
                blank=True,
                db_index=True,
                default="",
                help_text=(
                    "Keycloak group id of the tenant's organization. Sovereign approval "
                    "authority is scoped to members of this group, so a dataspace_manager "
                    "of one tenant can never act for another. See SPEED-474 / SPEED-1243."
                ),
                max_length=255,
            ),
        ),
    ]
