from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("data_product", "0004_dataproduct_metadata"),
    ]

    operations = [ 
        migrations.AddField(
            model_name="dataproduct",
            name="is_published_to_dataspace",
            field=models.BooleanField(
                default=False,
                help_text="Set to True when the product is published to a Dataspace.",
            ),
        ),
    ]
