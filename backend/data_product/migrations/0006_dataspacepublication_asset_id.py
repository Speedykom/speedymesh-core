import uuid

from django.db import migrations, models


def backfill_asset_ids(apps, schema_editor):
    DataspacePublication = apps.get_model("data_product", "DataspacePublication")
    for pub in DataspacePublication.objects.filter(asset_id__isnull=True).iterator():
        pub.asset_id = uuid.uuid4()
        pub.save(update_fields=["asset_id"])


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0005_dataspacepublication_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="dataspacepublication",
            name="asset_id",
            field=models.UUIDField(null=True),
        ),
        migrations.RunPython(backfill_asset_ids, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="dataspacepublication",
            name="asset_id",
            field=models.UUIDField(unique=True),
        ),
    ]
