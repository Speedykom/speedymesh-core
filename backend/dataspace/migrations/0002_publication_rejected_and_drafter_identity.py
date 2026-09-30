from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("dataspace", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="dataspacepublication",
            name="published_by_keycloak_id",
            field=models.CharField(
                blank=True,
                default="",
                help_text=(
                    "Keycloak user id (sub) of the person who drafted/submitted this publication. "
                    "Used to refuse self-approval: the organization reviewer must be a different "
                    "person from the drafter. See SPEED-1243."
                ),
                max_length=255,
            ),
        ),
        migrations.AlterField(
            model_name="dataspacepublication",
            name="status",
            field=models.CharField(
                choices=[
                    ("pending_approval", "Pending Approval"),
                    ("approved", "Approved"),
                    ("rejected", "Rejected"),
                    ("revoked", "Revoked"),
                ],
                default="pending_approval",
                max_length=20,
            ),
        ),
    ]
