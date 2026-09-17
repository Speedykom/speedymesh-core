"""Retire the ORM field while preserving database compatibility."""

from importlib import import_module

from django.db import migrations

legacy = import_module("data_product.migrations.0017_remove_dataproduct_is_published_to_dataspace")


class Migration(migrations.Migration):
    replaces = [("data_product", "0017_remove_dataproduct_is_published_to_dataspace")]
    dependencies = [("data_product", "0016_move_dataspace_models_to_dataspace_app")]

    operations = [
        migrations.RunPython(legacy._preserve_orphan_publication_flags, legacy._derive_is_published_to_dataspace),
        # New code omits this NOT NULL column on INSERT. Keep a database default
        # while applications using the previous schema still require the column.
        migrations.RunSQL(
            "ALTER TABLE dataproduct_dataproduct ALTER COLUMN is_published_to_dataspace SET DEFAULT FALSE",
            reverse_sql=migrations.RunSQL.noop,
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RemoveField(model_name="dataproduct", name="is_published_to_dataspace"),
            ],
        ),
    ]
