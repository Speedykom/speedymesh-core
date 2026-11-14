from django.db import migrations, models

# Frozen copy of the runtime rule (data_contract.quality.compliance), so past
# runs get the compliance they would get today; importing the live helper
# would make history change with runtime code. Keep this mapping consistent with
# that this copy matches the runtime.
SCORED_STATUSES = ("passed", "failed", "warning")


def _compliance(checks):
    ran = passed = not_run = 0
    for check in checks if isinstance(checks, list) else []:
        if not isinstance(check, dict):
            continue
        result = str(check.get("result") or "unknown").strip().lower()
        if result not in SCORED_STATUSES:
            not_run += 1
            continue
        ran += 1
        passed += result == "passed"
    return {
        "compliance_score": round(passed * 100 / ran, 2) if ran else None,
        "passed_checks": passed,
        "ran_checks": ran,
        "not_run_checks": not_run,
    }


def backfill_compliance(apps, schema_editor):
    ValidationResult = apps.get_model("data_product", "ValidationResult")
    for validation_result in ValidationResult.objects.all().only("id", "checks").iterator():
        ValidationResult.objects.filter(pk=validation_result.pk).update(**_compliance(validation_result.checks))


class Migration(migrations.Migration):
    dependencies = [
        ("data_product", "0027_pin_data_contract_versions"),
    ]

    operations = [
        migrations.AddField(
            model_name="validationresult",
            name="compliance_score",
            field=models.FloatField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="validationresult",
            name="passed_checks",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="validationresult",
            name="ran_checks",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="validationresult",
            name="not_run_checks",
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.RunPython(backfill_compliance, migrations.RunPython.noop),
    ]
