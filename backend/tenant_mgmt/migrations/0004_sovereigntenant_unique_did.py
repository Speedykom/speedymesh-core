from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("tenant_mgmt", "0003_sovereigntenant_did_tier"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="sovereigntenant",
            constraint=models.UniqueConstraint(
                condition=models.Q(("did", ""), _negated=True),
                fields=("did",),
                name="tenant_did_unique_when_set",
            ),
        ),
        migrations.AddConstraint(
            model_name="sovereigntenant",
            constraint=models.UniqueConstraint(
                condition=models.Q(("did_domain", ""), _negated=True),
                fields=("did_domain",),
                name="tenant_did_domain_unique_when_set",
            ),
        ),
    ]
