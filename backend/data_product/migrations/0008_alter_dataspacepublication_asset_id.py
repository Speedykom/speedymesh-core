import uuid

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0007_merge_dataspacepublication_0006_leaves"),
    ]

    operations = [
        migrations.AlterField(
            model_name="dataspacepublication",
            name="asset_id",
            field=models.UUIDField(default=uuid.uuid4, unique=True),
        ),
    ]
