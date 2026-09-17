from django.db import migrations, models

# Reserve resource names until cleanup has finished. This must cover the old
# slot too, so enforce it in PostgreSQL rather than only in new serializers.
RESERVE_NAMES = """
CREATE FUNCTION reserve_data_product_cleanup_name() RETURNS trigger AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.name, 1146));
    IF TG_TABLE_NAME = 'dataproduct_dataproduct' AND EXISTS (
        SELECT 1 FROM data_product_dataproductcleanup WHERE name = NEW.name
    ) THEN
        RAISE EXCEPTION 'Data product resource cleanup is still pending for this name'
            USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER reserve_product_name BEFORE INSERT OR UPDATE OF name
    ON dataproduct_dataproduct FOR EACH ROW
    EXECUTE FUNCTION reserve_data_product_cleanup_name();
CREATE TRIGGER reserve_cleanup_name BEFORE INSERT
    ON data_product_dataproductcleanup FOR EACH ROW
    EXECUTE FUNCTION reserve_data_product_cleanup_name();
"""

RELEASE_NAMES = """
DROP TRIGGER reserve_product_name ON dataproduct_dataproduct;
DROP TRIGGER reserve_cleanup_name ON data_product_dataproductcleanup;
DROP FUNCTION reserve_data_product_cleanup_name();
"""


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0018_restore_publication_flag"),
    ]

    operations = [
        migrations.CreateModel(
            name="DataProductCleanup",
            fields=[
                ("data_product_id", models.UUIDField(primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=255)),
                ("owner_id", models.CharField(max_length=255)),
                ("bucket", models.CharField(max_length=255)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
            ],
        ),
        migrations.RunSQL(RESERVE_NAMES, reverse_sql=RELEASE_NAMES),
    ]
