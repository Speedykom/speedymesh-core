"""Repair installations that already ran the original destructive 0017."""

from importlib import import_module

from django.db import migrations


def restore_flag(apps, schema_editor):
    connection = schema_editor.connection
    with connection.cursor() as cursor:
        columns = connection.introspection.get_table_description(cursor, "dataproduct_dataproduct")
        missing = "is_published_to_dataspace" not in {column.name for column in columns}
        if missing:
            cursor.execute(
                "ALTER TABLE dataproduct_dataproduct "
                "ADD COLUMN is_published_to_dataspace boolean NOT NULL DEFAULT FALSE"
            )
        else:
            cursor.execute(
                "ALTER TABLE dataproduct_dataproduct ALTER COLUMN is_published_to_dataspace SET DEFAULT FALSE"
            )
    if missing:
        legacy = import_module("data_product.migrations.0017_remove_dataproduct_is_published_to_dataspace")
        legacy._derive_is_published_to_dataspace(apps, schema_editor)


class Migration(migrations.Migration):
    dependencies = [("data_product", "0017_retain_publication_flag")]
    operations = [migrations.RunPython(restore_flag, migrations.RunPython.noop)]
