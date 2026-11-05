import sys

from django.core.exceptions import ValidationError
from django.db import migrations


def _port_contract_ids(ports):
    return {
        str(port["dataContractId"]).strip()
        for port in ports
        if isinstance(port, dict) and str(port.get("dataContractId") or "").strip()
    }


def _product_owner(team):
    members = team.get("members") if isinstance(team, dict) else None
    return next((str(m["id"]) for m in members or [] if isinstance(m, dict) and m.get("role") == "owner"), None)


def _data_contract_owner(team):
    members = team if isinstance(team, list) else []
    return next((str(m["userID"]) for m in members if isinstance(m, dict) and m.get("role") == "owner"), None)


def pin_data_contract_versions(apps, schema_editor):
    """Pin each existing data product to the current version of the data contract its ports name.

    Only an unambiguous reference is pinned: exactly one data contract that still exists.
    The ports are left as they are: the previous release still reads them during a rolling upgrade.
    """
    DataProduct = apps.get_model("data_product", "DataProduct")
    DataContract = apps.get_model("data_contract", "DataContract")
    DataContractVersion = apps.get_model("data_contract", "DataContractVersion")

    for product in DataProduct.objects.filter(data_contract_version__isnull=True):
        ports = product.output_ports if isinstance(product.output_ports, list) else []
        contract_ids = _port_contract_ids(ports)
        if len(contract_ids) != 1:
            continue
        try:
            data_contract = DataContract.objects.filter(id=next(iter(contract_ids))).first()
        except (ValidationError, ValueError):
            continue
        if data_contract is None:
            continue
        version = DataContractVersion.objects.filter(data_contract=data_contract, version=data_contract.version).first()
        if version is None:
            continue
        product.data_contract_version = version
        product.save(update_fields=["data_contract_version"])
        # Pinned as before, but the product now follows edits by a data contract owner it may not share.
        owner = _product_owner(product.team)
        if owner is None or owner != _data_contract_owner(data_contract.team):
            sys.stdout.write(
                f"\n  data product {product.name} ({product.id}) was linked to data contract "
                f"{data_contract.name}, whose owner is not the product's; check it"
            )

    # The new code no longer reads the ports, so name what could not be linked for someone to link by hand.
    for product in DataProduct.objects.filter(data_contract_version__isnull=True):
        ports = product.output_ports if isinstance(product.output_ports, list) else []
        referenced = sorted(_port_contract_ids(ports))
        if referenced:
            sys.stdout.write(
                f"\n  data product {product.name} ({product.id}) was not linked; its ports named {', '.join(referenced)}"
            )


def restore_port_contract_ids(apps, schema_editor):
    """Write the pinned data contract back into the ports, the only place older code reads it."""
    DataProduct = apps.get_model("data_product", "DataProduct")

    for product in DataProduct.objects.filter(data_contract_version__isnull=False).select_related(
        "data_contract_version"
    ):
        contract_id = str(product.data_contract_version.data_contract_id)
        ports = product.output_ports if isinstance(product.output_ports, list) else []
        product.output_ports = [
            {**port, "dataContractId": contract_id} if isinstance(port, dict) else port for port in ports
        ] or [{"dataContractId": contract_id}]
        product.data_contract_version = None
        product.save(update_fields=["data_contract_version", "output_ports"])


class Migration(migrations.Migration):

    dependencies = [
        ("data_contract", "0008_version_drifted_data_contracts"),
        ("data_product", "0026_dataproduct_data_contract_version"),
    ]

    operations = [
        migrations.RunPython(pin_data_contract_versions, restore_port_contract_ids),
    ]
