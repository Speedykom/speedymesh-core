# datacontract/migrations/0003_merge_datacontract_dataproduct.py

from django.db import migrations, models
import uuid

class Migration(migrations.Migration):

    dependencies = [
        ('dataproduct', '0002_alter_dataproduct_id_alter_dataproduct_owner_id'),
        ('datacontract', '0002_datacontract_team'),
    ]

    operations = [
        migrations.AlterField(
            model_name='dataproduct',
            name='id',
            field=models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False),
        ),
        migrations.AlterField(
            model_name='dataproduct',
            name='owner_id',
            field=models.UUIDField(default=uuid.uuid4, editable=False),
        ),
        
        migrations.AddField(
            model_name='datacontract',
            name='team',
            field=models.CharField(max_length=255, null=True),
        ),
    ]
