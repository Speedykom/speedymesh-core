import hashlib

from django.db import migrations


def backfill_current_versions(apps, schema_editor):
    """Snapshot each data contract's current state as its first version.

    No MinIO calls here: minio_version_id stays empty, and regenerate_datacontracts_yaml
    fills it in when the latest MinIO object matches. Older history stays in MinIO only.
    """
    from utils.yaml_generator import DataContractYamlGenerator

    DataContract = apps.get_model("data_contract", "DataContract")
    DataContractVersion = apps.get_model("data_contract", "DataContractVersion")
    generator = DataContractYamlGenerator()

    for data_contract in DataContract.objects.filter(versions__isnull=True):
        document = generator.generateODCSDataContractYaml(data_contract)
        DataContractVersion.objects.create(
            data_contract=data_contract,
            version=data_contract.version,
            document=document,
            checksum=hashlib.sha256(document.encode("utf-8")).hexdigest(),
        )


class Migration(migrations.Migration):

    dependencies = [
        ("data_contract", "0003_data_contract_version"),
    ]

    operations = [
        # Reversing must not delete versions written after the backfill; 0003's reverse drops the table.
        migrations.RunPython(backfill_current_versions, migrations.RunPython.noop),
    ]
