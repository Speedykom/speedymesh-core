import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("pipeline", "0006_pipeline_team"),
        ("data_product", "0030_retire_team_json_and_organization"),
    ]

    operations = [
        migrations.AddField(
            model_name="dataproduct",
            name="pipeline_fk",
            field=models.OneToOneField(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="data_product",
                to="pipeline.pipeline",
            ),
        ),
    ]
