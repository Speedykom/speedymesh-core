import logging

from django.db import migrations

logger = logging.getLogger(__name__)


def _seeded_table(schema):
    """The one table of a schema in the legacy schema shape, else None.

    The legacy schema used `[{table, description, properties}]`; the portal
    reads a single schema object, so those contracts showed no fields.
    """
    if not isinstance(schema, list) or len(schema) != 1:
        return None
    table = schema[0]
    if not isinstance(table, dict) or "name" in table or not isinstance(table.get("table"), str):
        return None
    return table


def _portal_schema(table):
    """Return the current schema object."""
    schema = {"name": table["table"], "physicalType": "table"}
    if table.get("description"):
        schema["description"] = table["description"]
    schema.update(
        {
            "properties": table.get("properties") or [],
            "example": table.get("example") or [],
            "quality": table.get("quality") or [],
        }
    )
    return schema


def unwrap_seeded_contract_schemas(apps, schema_editor):
    DataContract = apps.get_model("data_contract", "DataContract")
    converted = 0
    for contract in DataContract.objects.all().only("id", "schema").iterator():
        table = _seeded_table(contract.schema)
        if table is not None:
            DataContract.objects.filter(pk=contract.pk).update(schema=_portal_schema(table))
            converted += 1
    # Only seeded dev/test data has this shape, so a deployment without it should log 0.
    logger.info("Converted %d seeded data contract schema(s) to the portal's schema object.", converted)


class Migration(migrations.Migration):
    dependencies = [
        ("data_contract", "0006_backfill_quality_rule_ids"),
    ]

    operations = [
        # Reversing is a no-op: a converted schema cannot be told apart from one the
        # portal wrote, and every reader accepts the object shape.
        migrations.RunPython(unwrap_seeded_contract_schemas, migrations.RunPython.noop),
    ]
