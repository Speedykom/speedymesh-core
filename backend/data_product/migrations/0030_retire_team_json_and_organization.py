"""Make the team and owner links the model's team and owner, without breaking the previous release.

The ORM stops using the ``team`` JSON and the ``organization`` text, but the columns stay in
the table: the slot serving the previous release still reads and writes them while a
deploy is overlapping, or after a rollback during the migration overlap window. New code keeps writing them through ``data_product.legacy_columns``, and
they get a database default so an insert that omits them is not rejected. The GIN index on
``team`` stays too. The columns, the index and the nullability of the links are for a later
release, once no slot that reads them can be a rollback target.
"""

from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0029_backfill_team_and_owner_links"),
    ]

    operations = [
        migrations.RunSQL(
            "ALTER TABLE dataproduct_dataproduct ALTER COLUMN team SET DEFAULT '{}'::jsonb",
            reverse_sql="ALTER TABLE dataproduct_dataproduct ALTER COLUMN team DROP DEFAULT",
        ),
        migrations.RunSQL(
            "ALTER TABLE dataproduct_dataproduct ALTER COLUMN organization SET DEFAULT ''",
            reverse_sql="ALTER TABLE dataproduct_dataproduct ALTER COLUMN organization DROP DEFAULT",
        ),
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RemoveIndex(model_name="dataproduct", name="dataprod_team_gin"),
                migrations.RemoveField(model_name="dataproduct", name="team"),
                migrations.RemoveField(model_name="dataproduct", name="organization"),
            ],
        ),
        # The links' columns are new, so renaming them cannot affect the previous release.
        migrations.RenameField(model_name="dataproduct", old_name="team_fk", new_name="team"),
        migrations.RenameField(model_name="dataproduct", old_name="owner_fk", new_name="owner"),
    ]
