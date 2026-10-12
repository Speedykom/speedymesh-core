from django.db import migrations

# Frozen copy of the check type mapping and summary rules as they were when
# this repair was written. 0021 is already published and must stay as it was;
# importing the live application helper would make history change with runtime
# code. Keep this mapping consistent with the runtime.
PORTAL_DIMENSIONS = ("schema", "completeness", "uniqueness", "validity", "freshness", "volume")
RESULT_STATUSES = ("passed", "failed", "warning", "error", "skipped", "unknown")
STATUS_PRIORITY = ("error", "failed", "warning", "passed", "skipped", "unknown")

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


def _empty_summary():
    return {
        dimension: {
            "status": "not_run",
            "counts": {"total": 0, **{status: 0 for status in RESULT_STATUSES}},
        }
        for dimension in PORTAL_DIMENSIONS
    }


def _dimension_for_check_type(check_type):
    normalized = str(check_type or "").strip().lower().replace("-", "_")
    if normalized.startswith("schema_") or normalized.endswith("_schema"):
        return "schema"
    return CHECK_TYPE_DIMENSIONS.get(normalized)


def _checks_with_dimensions(checks):
    if not isinstance(checks, list):
        return checks

    enriched = []
    for check in checks:
        if not isinstance(check, dict) or str(check.get("dimension") or "").strip():
            enriched.append(check)
            continue
        dimension = _dimension_for_check_type(check.get("type"))
        enriched.append({**check, "dimension": dimension} if dimension else check)
    return enriched


def _summary(checks):
    summary = _empty_summary()
    for check in checks if isinstance(checks, list) else []:
        if not isinstance(check, dict):
            continue
        dimension = str(check.get("dimension") or "").strip().lower()
        if not dimension:
            dimension = _dimension_for_check_type(check.get("type"))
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


def _has_no_dimension_totals(summary):
    if not isinstance(summary, dict):
        return True
    for dimension in PORTAL_DIMENSIONS:
        entry = summary.get(dimension)
        counts = entry.get("counts") if isinstance(entry, dict) else None
        total = counts.get("total") if isinstance(counts, dict) else None
        if isinstance(total, int) and not isinstance(total, bool) and total > 0:
            return False
    return True


def repair_legacy_validation_dimensions(apps, schema_editor):
    ValidationResult = apps.get_model("data_product", "ValidationResult")
    validation_results = ValidationResult.objects.all().only("id", "checks", "summary")

    for validation_result in validation_results.iterator():
        checks = validation_result.checks
        if not isinstance(checks, list) or not checks or not _has_no_dimension_totals(validation_result.summary):
            continue

        enriched_checks = _checks_with_dimensions(checks)
        repaired_summary = _summary(enriched_checks)
        updates = {}
        if enriched_checks != checks:
            updates["checks"] = enriched_checks
        if repaired_summary != validation_result.summary:
            updates["summary"] = repaired_summary
        if updates:
            ValidationResult.objects.filter(pk=validation_result.pk).update(**updates)


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0021_validationresult_summary"),
    ]

    operations = [
        migrations.RunPython(repair_legacy_validation_dimensions, migrations.RunPython.noop),
    ]
