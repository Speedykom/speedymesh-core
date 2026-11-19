"""Make the pipeline link the data product's pipeline, without breaking the previous release.

The ORM stops using the ``data_pipeline`` text, but the column stays in the table: the slot
serving the previous release still reads and writes it while a deploy is overlapping, or after a
rollback during the migration overlap window. New code keeps
writing it through ``DataProduct.save``, and it gets a database default so an insert that omits
it is not rejected. The column and the nullability of the link are for a later release, once no
slot that reads the text can be a rollback target.
"""

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0032_backfill_pipeline_link"),
    ]

    operations = [
        migrations.RunSQL(
            "ALTER TABLE dataproduct_dataproduct ALTER COLUMN data_pipeline SET DEFAULT ''",
            reverse_sql="ALTER TABLE dataproduct_dataproduct ALTER COLUMN data_pipeline DROP DEFAULT",
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RemoveField(model_name="dataproduct", name="data_pipeline"),
            ],
        ),
        # The link's column is new, so renaming it cannot affect the previous release.
        migrations.RenameField(model_name="dataproduct", old_name="pipeline_fk", new_name="pipeline"),
    ]
