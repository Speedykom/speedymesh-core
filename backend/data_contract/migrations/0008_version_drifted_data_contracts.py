import hashlib

import yaml
from django.db import migrations


def _comparable(document):
    content = yaml.safe_load(document) or {}
    content.pop("version", None)
    # Snapshots taken before custom properties existed simply omit the empty list.
    if not content.get("customProperties"):
        content.pop("customProperties", None)
    return content


def _next_patch(version):
    try:
        major, minor, patch = (int(part) for part in str(version).split(".")[:3])
    except (TypeError, ValueError):
        major, minor, patch = 1, 0, 0
    return major, minor, patch + 1


def version_drifted_data_contracts(apps, schema_editor):
    """Give each data contract a version matching its current state before data products pin one.

    Earlier data migrations edited data contracts in place (quality rule ids), so a current
    version could differ from the data contract it belongs to. No MinIO calls here:
    regenerate_datacontracts_yaml uploads the new YAML and links its MinIO version.
    """
    from utils.yaml_generator import DataContractYamlGenerator

    DataContract = apps.get_model("data_contract", "DataContract")
    DataContractVersion = apps.get_model("data_contract", "DataContractVersion")
    generator = DataContractYamlGenerator()

    for data_contract in DataContract.objects.all():
        current = DataContractVersion.objects.filter(data_contract=data_contract, version=data_contract.version).first()
        document = generator.generateODCSDataContractYaml(data_contract)
        if current is not None and _comparable(current.document) == _comparable(document):
            continue
        if current is not None:
            major, minor, patch = _next_patch(data_contract.version)
            while DataContractVersion.objects.filter(
                data_contract=data_contract, version=f"{major}.{minor}.{patch}"
            ).exists():
                patch += 1
            data_contract.version = f"{major}.{minor}.{patch}"
            DataContract.objects.filter(pk=data_contract.pk).update(version=data_contract.version)
            document = generator.generateODCSDataContractYaml(data_contract)
        DataContractVersion.objects.create(
            data_contract=data_contract,
            version=data_contract.version,
            document=document,
            checksum=hashlib.sha256(document.encode("utf-8")).hexdigest(),
        )


class Migration(migrations.Migration):

    dependencies = [
        ("data_contract", "0007_unwrap_seeded_contract_schemas"),
    ]

    operations = [
        # Reversing must not delete versions written after this ran; nothing else needs undoing.
        migrations.RunPython(version_drifted_data_contracts, migrations.RunPython.noop),
    ]
