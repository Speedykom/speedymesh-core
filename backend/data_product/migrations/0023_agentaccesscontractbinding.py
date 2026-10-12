import uuid

import django.db.models.deletion
from django.db import migrations, models


def _product_owner(team: object) -> str | None:
    if not isinstance(team, dict):
        return None
    # Same rule as DataProduct.owner_id: a malformed member denies.
    for member in (team or {}).get("members") or []:
        if not member:
            continue
        if not isinstance(member, dict):
            return None
        if member.get("role") == "owner" and member.get("id"):
            return str(member["id"])
    return None


def _contract_owner(team: object) -> str | None:
    if not isinstance(team, list):
        return None
    # Same rule as data_contract.views.contract_owner_id: the first owner decides.
    for member in team or []:
        if not isinstance(member, dict):
            return None
        if member.get("role") == "owner":
            return str(member["userID"]) if member.get("userID") else None
    return None


def backfill_governing_contracts(apps: object, schema_editor: object) -> None:
    DataProduct = apps.get_model("data_product", "DataProduct")
    DataContract = apps.get_model("data_contract", "DataContract")
    Binding = apps.get_model("data_product", "AgentAccessContractBinding")

    for product in DataProduct.objects.all().iterator():
        if not isinstance(product.output_ports, list):
            continue
        try:
            contract_ids = {
                uuid.UUID(str(port["dataContractId"]))
                for port in (product.output_ports or [])
                if isinstance(port, dict) and port.get("dataContractId")
            }
        except (AttributeError, TypeError, ValueError):
            continue
        if len(contract_ids) != 1:
            continue
        try:
            contract = DataContract.objects.get(pk=contract_ids.pop())
        except DataContract.DoesNotExist:
            continue
        owner_id = _product_owner(product.team)
        if owner_id and _contract_owner(contract.team) == owner_id:
            Binding.objects.create(product_id=product.pk, contract_id=contract.pk, set_by=owner_id)


def remove_backfilled_contracts(apps: object, schema_editor: object) -> None:
    apps.get_model("data_product", "AgentAccessContractBinding").objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [
        ("data_contract", "0005_datacontract_custom_properties"),
        ("data_product", "0022_repair_legacy_validation_dimensions"),
    ]

    operations = [
        migrations.CreateModel(
            name="AgentAccessContractBinding",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("set_by", models.CharField(max_length=255)),
                ("set_at", models.DateTimeField(auto_now=True)),
                (
                    "contract",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="governing_data_products",
                        to="data_contract.datacontract",
                    ),
                ),
                (
                    "product",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="agent_access_binding",
                        to="data_product.dataproduct",
                    ),
                ),
            ],
        ),
        migrations.RunPython(backfill_governing_contracts, remove_backfilled_contracts),
    ]
