from django.db import migrations, models

# Frozen copy of the runtime check type mapping (data_contract.quality), so a
# field_* check counts towards schema here exactly as it does at runtime;
# importing the live helper would make history change with runtime code.
# Keep this mapping consistent with the runtime.
PORTAL_DIMENSIONS = ("schema", "completeness", "uniqueness", "validity", "freshness", "volume")
RESULT_STATUSES = ("passed", "failed", "warning", "error", "skipped", "unknown")
STATUS_PRIORITY = ("error", "failed", "warning", "passed", "skipped", "unknown")


def _empty_summary():
    return {
        dimension: {
            "status": "not_run",
            "counts": {"total": 0, **{status: 0 for status in RESULT_STATUSES}},
        }
        for dimension in PORTAL_DIMENSIONS
    }


CHECK_TYPE_DIMENSIONS = {
    "schema": "schema",
    "field_is_present": "schema",
    "field_type": "schema",
    "field_required": "schema",
    "field_unique": "schema",
    "field_min_length": "schema",
    "field_max_length": "schema",
    "field_minimum": "schema",
    "field_maximum": "schema",
    "field_not_equal": "schema",
    "field_regex": "schema",
    "field_enum": "schema",
}


def _dimension_for_check_type(check_type):
    normalized = str(check_type or "").strip().lower().replace("-", "_")
    if normalized.startswith("schema_") or normalized.endswith("_schema"):
        return "schema"
    return CHECK_TYPE_DIMENSIONS.get(normalized)


def _summary(checks):
    summary = _empty_summary()
    for check in checks if isinstance(checks, list) else []:
        if not isinstance(check, dict):
            continue
        dimension = str(check.get("dimension") or "").strip().lower()
        if not dimension:
            dimension = _dimension_for_check_type(check.get("type")) or ""
        if dimension not in summary:
            continue
        result = str(check.get("result") or "unknown").strip().lower()
        if result not in RESULT_STATUSES:
            result = "unknown"
        counts = summary[dimension]["counts"]
        counts["total"] += 1
        counts[result] += 1

    for dimension_summary in summary.values():
        counts = dimension_summary["counts"]
        if counts["total"]:
            dimension_summary["status"] = next(status for status in STATUS_PRIORITY if counts[status])
    return summary


def backfill_validation_summaries(apps, schema_editor):
    ValidationResult = apps.get_model("data_product", "ValidationResult")
    for validation_result in ValidationResult.objects.all().only("id", "checks").iterator():
        ValidationResult.objects.filter(pk=validation_result.pk).update(summary=_summary(validation_result.checks))


class Migration(migrations.Migration):
    dependencies = [
        ("data_contract", "0006_backfill_quality_rule_ids"),
        ("data_product", "0019_data_product_cleanup"),
    ]

    operations = [
        migrations.AddField(
            model_name="validationresult",
            name="summary",
            field=models.JSONField(default=dict),
        ),
        migrations.RunPython(backfill_validation_summaries, migrations.RunPython.noop),
    ]
