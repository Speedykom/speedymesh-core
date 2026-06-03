from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('data_product', '0005_dataspacepublication_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='dataspacepublication',
            name='policy_template_ref',
            field=models.CharField(blank=True, default='', max_length=255),
        ),
    ]
