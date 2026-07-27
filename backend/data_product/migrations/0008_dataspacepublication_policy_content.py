from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0007_merge_0006_migrations"),
    ]

    operations = [
        migrations.AddField(
            model_name="dataspacepublication",
            name="policy_content",
            field=models.JSONField(
                blank=True,
                default=dict,
                help_text=(
                    "Full ODRL policy document (JSON-LD). When set, this is returned verbatim "
                    "by GET /assets/{id}/policy. When empty, a minimal policy is generated from "
                    "policy_template_ref."
                ),
            ),
        ),
    ]
