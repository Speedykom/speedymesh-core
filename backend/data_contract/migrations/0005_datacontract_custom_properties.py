from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("data_contract", "0004_backfill_data_contract_versions"),
    ]

    operations = [
        migrations.AddField(
            model_name="datacontract",
            name="custom_properties",
            field=models.JSONField(blank=True, default=list),
        ),
    ]
