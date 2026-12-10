from django.db import migrations, models
from django.db.models import Count, Q


def refuse_duplicate_links(apps, schema_editor):
    """Stop with the tenants to fix instead of a bare IntegrityError, if one group id is already on two tenants.

    Which of them is the organization's real tenant is a hand decision, so nothing is changed here.
    """
    SovereignTenant = apps.get_model("tenant_mgmt", "SovereignTenant")
    duplicated = (
        SovereignTenant.objects.exclude(keycloak_group_id="")
        .values("keycloak_group_id")
        .annotate(tenants=Count("id"))
        .filter(tenants__gt=1)
        .values_list("keycloak_group_id", flat=True)
    )
    if not duplicated:
        return
    lines = [
        f"  {group_id}: "
        + ", ".join(
            f"{name} ({pk})"
            for pk, name in SovereignTenant.objects.filter(keycloak_group_id=group_id).values_list("id", "org_name")
        )
        for group_id in duplicated
    ]
    raise RuntimeError(
        "These Keycloak group ids are linked to more than one sovereign tenant. Keep the link on the organization's "
        "real tenant, clear it on the others (Django admin), then run the migration again:\n" + "\n".join(lines)
    )


class Migration(migrations.Migration):

    dependencies = [
        ("tenant_mgmt", "0004_sovereigntenant_unique_did"),
    ]

    operations = [
        migrations.RunPython(refuse_duplicate_links, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="sovereigntenant",
            constraint=models.UniqueConstraint(
                condition=~Q(keycloak_group_id=""),
                fields=("keycloak_group_id",),
                name="unique_sovereign_tenant_keycloak_group_id",
            ),
        ),
    ]
