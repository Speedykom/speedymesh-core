from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0015_dataspacepublication_sovereign_tenant"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.DeleteModel(name="DataspaceTransfer"),
                migrations.DeleteModel(name="DataspacePublication"),
            ],
            database_operations=[],
        ),
    ]
