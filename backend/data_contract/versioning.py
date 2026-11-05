import copy
import hashlib
import io

import yaml
from django.conf import settings
from django.utils import timezone

from data_contract.models import DataContractVersion
from data_product.models import DataProduct
from utils.minio import client
from utils.yaml_generator import DataContractYamlGenerator


def data_contract_object_name(data_contract):
    return f"{data_contract.name}/{data_contract.name}.yaml"


def document_checksum(document: str) -> str:
    return hashlib.sha256(document.encode("utf-8")).hexdigest()


def upload_document(data_contract, document: str, bucket_name=None, metadata=None):
    """Upload a data contract YAML as the latest MinIO object and return its MinIO version id."""
    body = document.encode("utf-8")
    result = client.put_object(
        bucket_name=bucket_name or settings.DATA_CONTRACTS_BUCKET_NAME,
        object_name=data_contract_object_name(data_contract),
        data=io.BytesIO(body),
        length=len(body),
        content_type="application/x-yaml",
        metadata=metadata or {"uploaded": f"{timezone.now()}"},
    )
    return result.version_id


def same_content(document: str, other: str) -> bool:
    """Compare YAML documents by content: jsonb storage reorders keys without changing anything."""
    return yaml.safe_load(document) == yaml.safe_load(other)


def _content_without_version(document: str) -> dict:
    content = yaml.safe_load(document)
    content.pop("version", None)
    return content


def matches_current_version(data_contract, changes: dict) -> bool:
    """True when applying changes would publish the same content as the current version.

    Compares parsed content, not bytes: clients may send the same values in a different key order.
    """
    current_version = data_contract.current_version
    if current_version is None:
        return False
    candidate = copy.copy(data_contract)
    for field, value in changes.items():
        setattr(candidate, field, value)
    document = DataContractYamlGenerator().generateODCSDataContractYaml(candidate)
    return _content_without_version(document) == _content_without_version(current_version.document)


def publish_data_contract_version(data_contract, restored_from=None):
    """Snapshot the data contract's current state as a new version and upload it to MinIO.

    The data contract's products move to the new version. Call inside a transaction so a
    failed upload also rolls back the version row and the move.
    """
    document = DataContractYamlGenerator().generateODCSDataContractYaml(data_contract)
    minio_version_id = upload_document(data_contract, document)
    version = DataContractVersion.objects.create(
        data_contract=data_contract,
        version=data_contract.version,
        document=document,
        checksum=document_checksum(document),
        minio_version_id=minio_version_id,
        restored_from=restored_from,
    )
    # Products follow the latest version until upgrading a product becomes an explicit step.
    DataProduct.objects.filter(data_contract_version__data_contract=data_contract).update(data_contract_version=version)
    return version
