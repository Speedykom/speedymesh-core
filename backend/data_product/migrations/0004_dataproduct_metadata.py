from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('data_product', '0003_remove_dataproduct_metadata'),
    ]

    operations = [
        migrations.AddField(
            model_name='dataproduct',
            name='metadata',
            field=models.JSONField(default=dict),
        ),
    ]
