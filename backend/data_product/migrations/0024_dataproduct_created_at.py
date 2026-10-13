from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0023_agentaccesscontractbinding"),
    ]

    operations = [
        # Added without auto_now_add first so products that already exist stay
        # empty instead of all being stamped with the time of this migration.
        migrations.AddField(
            model_name="dataproduct",
            name="created_at",
            field=models.DateTimeField(null=True),
        ),
        migrations.AlterField(
            model_name="dataproduct",
            name="created_at",
            field=models.DateTimeField(
                auto_now_add=True,
                null=True,
                help_text="Exact creation time; empty for products created before this field existed.",
            ),
        ),
    ]
