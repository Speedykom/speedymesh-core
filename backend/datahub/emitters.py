"""What the backend tells DataHub about products, domains and tags.

Registered on the core metadata hook by ``DatahubConfig.ready()``, so the
handler exists only when the ``datahub`` module is on. Every call is best
effort: the hook runs it after the commit on its own thread, a GMS failure
is logged, and nothing here can reach a view.

Allowlisted fields only. A product aspect carries its name, the description
texts, the portal link, its logical datasets, domain, tags and two owners:
the person and the team, under the urns the identity sync gives the same
Keycloak user and group (``identity_sync.user_urn`` and ``group_urn``), so
the owner links resolve to the entities the sync maintains. Team rosters,
Keycloak subject ids, servers, validation diagnostics and consumer lists
never leave the backend. Contract validation outcomes leave only as
assertion result states and timestamps.

The slug of a tag name: lowercase, every run of whitespace or slashes
becomes one dash, leading and trailing dashes dropped, so
``Public Health / Surveillance`` is ``public-health-surveillance``.

Tags are addressed by that slug. Two names that map to one slug would
address the same entity: the first to reach GMS keeps it, and a later
distinct name is logged and skipped, as a tag entity and as a product's tag
link alike, so a product never links a lost name under the winner's urn.
Nothing deletes a tag row today, and the reconcile cannot retire the
entity of a removed tag: ``tagProperties`` has no custom properties, so the
emitter marker cannot be stamped on it and the backend cannot tell its
tags from the ones a steward or a recipe made.

The Airflow DAG of a product is a ``dataFlow`` the DataHub Airflow plugin
publishes and owns: it writes ``dataFlowInfo``, ``status``, ``ownership``
and ``globalTags`` and rewrites all four at every DAG run. The backend adds
the one aspect of its own, ``domains``, to a flow the plugin has published,
and nothing else; see ``emit_flow``. The link from the product to its flow
sits on the product: the flow urn is one of its assets.

Each emitter returns whether it wrote its entity: False when the row is
gone before the emission runs, or when a tag is skipped.
"""

import logging
import os
import re
from typing import Callable, Dict, Iterable, List, Optional, Union
from uuid import UUID

import requests
from django.core.exceptions import ValidationError
from keycloak.exceptions import KeycloakError

from data_lineage import urns
from data_lineage.datahub_client import DataHubError
from data_lineage.hop_source import pipeline_stem
from data_product.models import DataProduct
from domain.models import Domain
from tag.models import Tag
from utils.keycloak_auth import get_keycloak_admin
from utils.usernames import is_reserved_username

from .contracts import (
    contract_urns_for_product,
    emit_data_contract,
    retire_contract_entities_for_datasets,
    retire_contract_urns,
)
from .datasets import ensure_platform, is_logical_dataset_urn, logical_dataset_entries
from .gms import GmsWriter, with_marker
from .identity_sync import IdentitySyncError, group_urn, user_urn

logger = logging.getLogger(__name__)

_SLUG_SEPARATORS = re.compile(r"[\s/]+")


def slug(text: str) -> str:
    return _SLUG_SEPARATORS.sub("-", str(text or "").strip().lower()).strip("-")


def product_urn(product_id: Union[str, UUID]) -> str:
    return f"urn:li:dataProduct:{product_id}"


def domain_urn(domain_id: Union[str, UUID]) -> str:
    return f"urn:li:domain:{domain_id}"


def tag_urn(name: str) -> str:
    return f"urn:li:tag:{slug(name)}"


def domains_aspect(product: DataProduct) -> dict:
    """The product's domain, on the product entity and on the flow of its DAG alike."""
    return {"domains": [domain_urn(product.domain_id)] if product.domain_id else []}


def flow_urn(product: DataProduct) -> Optional[str]:
    """The DataFlow urn of the product's Airflow DAG; None for a product without a pipeline.

    A product built from a pipeline has a DAG named after it: the wizard
    hands Airflow the product name as the DAG id, and the plugin publishes
    the flow as ``urn:li:dataFlow:(airflow,<dag id>,prod)``, the form
    ``data_lineage.urns.airflow_flow_urn`` builds.
    """
    if pipeline_stem(product.data_pipeline) is None:
        return None
    return urns.airflow_flow_urn(product.name)


def tag_holder(writer: GmsWriter, urn: str) -> str:
    """The name the DataHub tag at ``urn`` carries; empty when GMS has no such tag."""
    existing = writer.get_entity("tag", urn, aspects=["tagProperties"]) or {}
    return str((existing.get("tagProperties") or {}).get("name") or "")


def claimed_tag_urn(writer: GmsWriter, name: str) -> Optional[str]:
    """The urn a tag name may use, or None (logged) when another name already holds its slug in GMS."""
    urn = tag_urn(name)
    holder = tag_holder(writer, urn)
    if holder and holder != name:
        logger.warning("Tag %r maps to the DataHub tag %r already holds and is skipped", name, holder)
        return None
    return urn


def tag_urns(writer: GmsWriter, names: Iterable[str]) -> List[str]:
    """One urn per tag a product may link, in the given order.

    A later name on a slug already taken in this list, and a name whose slug
    another name holds in GMS, are logged and left out: the decision
    ``emit_tag`` takes, so a product never links a lost name under the
    winner's urn.
    """
    name_by_urn: Dict[str, str] = {}
    for name in names:
        urn = tag_urn(name)
        if urn in name_by_urn:
            logger.warning("Tag %r maps to the same DataHub tag as %r and is skipped", name, name_by_urn[urn])
            continue
        if claimed_tag_urn(writer, name) is not None:
            name_by_urn[urn] = name
    return list(name_by_urn)


def portal_url(path: str) -> Optional[str]:
    """The portal page for a path, or None when no portal address is configured."""
    base = (os.getenv("KEYCLOAK_REDIRECT_URI") or "").strip().rstrip("/")
    return f"{base}{path}" if base else None


def description_text(description: Union[str, dict, None]) -> str:
    """Purpose, limitations and usage of a description JSON as one text."""
    if isinstance(description, str):
        return description.strip()
    if not isinstance(description, dict):
        return ""
    parts = []
    purpose = str(description.get("purpose") or "").strip()
    if purpose:
        parts.append(purpose)
    for key, label in (("limitations", "Limitations"), ("usage", "Usage")):
        value = str(description.get(key) or "").strip()
        if value:
            parts.append(f"{label}: {value}")
    return "\n\n".join(parts)


def owners(product: DataProduct) -> List[dict]:
    """The owner and the team under the urns the identity sync gives them.

    Both are resolved through Keycloak before either is written. When one
    lookup fails or answers nothing, or the group path cannot be named the
    way the sync names it, the list is empty and the failure is logged: the
    aspect is then left out as a whole, so a stale ownership aspect is never
    overwritten with nothing, and never with half the truth.
    """
    try:
        admin = get_keycloak_admin()
        username = str((admin.get_user(product.owner_id) or {}).get("username") or "")
        path = str((admin.get_group(product.team_id) or {}).get("path") or "")
    except (KeycloakError, requests.RequestException, ValidationError) as exc:
        logger.warning("Could not resolve the owners of data product %s; ownership is left out: %s", product.id, exc)
        return []
    if not username or not path:
        logger.warning("Data product %s resolves to no owner username or team path; ownership is left out", product.id)
        return []
    if is_reserved_username(username):
        logger.warning("Data product %s resolves to a reserved owner username; ownership is left out", product.id)
        return []
    try:
        team_urn = group_urn(path)
    except IdentitySyncError as exc:
        logger.warning(
            "Data product %s has a team the identity sync cannot name; ownership is left out: %s", product.id, exc
        )
        return []
    return [
        {"owner": user_urn(username), "type": "TECHNICAL_OWNER"},
        {"owner": team_urn, "type": "DATA_STEWARD"},
    ]


def asset_urns(product: DataProduct, dataset_urns: List[str]) -> List[str]:
    """The product's assets: its logical datasets, then the flow of its DAG when it has a pipeline.

    The flow is the link between the product and its pipeline in DataHub: the
    product page lists the flow, the flow page names the product. The flow
    entity stays the plugin's; ``listed_assets`` never retires it.
    """
    flow = flow_urn(product)
    return [*dataset_urns, flow] if flow else list(dataset_urns)


def product_aspects(
    writer: GmsWriter,
    product: DataProduct,
    dataset_urns: List[str],
    external_url: Optional[str],
    resolved_owners: List[dict],
) -> Dict[str, dict]:
    properties = {
        "name": product.name,
        "description": description_text(product.description),
        "assets": [{"destinationUrn": urn} for urn in asset_urns(product, dataset_urns)],
        "customProperties": with_marker(),
    }
    if external_url:
        properties["externalUrl"] = external_url
    aspects: Dict[str, dict] = {
        "dataProductProperties": properties,
        "domains": domains_aspect(product),
        "globalTags": {
            "tags": [{"tag": urn} for urn in tag_urns(writer, (tag.name for tag in product.tags.order_by("name")))]
        },
        "status": {"removed": False},
    }
    if resolved_owners:
        aspects["ownership"] = {"owners": resolved_owners}
    return aspects


def listed_assets(writer: GmsWriter, urn: str, own_flow: Optional[str] = None) -> List[str]:
    """The logical datasets GMS lists as the product's assets; empty when GMS has no entry for it.

    Only logical datasets count: the flow of the product's own DAG
    (``own_flow``, expected there and not worth a line), or an asset somebody
    attached in the DataHub UI, a physical dataset ingestion owns for
    instance, is never the backend's to retire.
    """
    entity = writer.get_entity("dataProduct", urn, aspects=["dataProductProperties"]) or {}
    assets = (entity.get("dataProductProperties") or {}).get("assets") or []
    dataset_urns = []
    for asset in assets:
        destination = str((asset or {}).get("destinationUrn") or "")
        if is_logical_dataset_urn(destination):
            dataset_urns.append(destination)
        elif destination and destination != own_flow:
            logger.info(
                "Data product %s lists %s as an asset; it is not a logical dataset and is left alone", urn, destination
            )
    return dataset_urns


FLOW_WRITTEN = "written"
FLOW_UNPUBLISHED = "unpublished"
FLOW_NO_PIPELINE = "no_pipeline"


def emit_flow(writer: GmsWriter, product: DataProduct) -> str:
    """The product's domain on the flow of its DAG; says whether it was written, or why not.

    The DataHub Airflow plugin owns the flow: it writes ``dataFlowInfo``,
    ``status``, ``ownership`` and ``globalTags`` and rewrites all four at
    every DAG run, so anything the backend put in them would be gone by the
    next run. ``domains`` is the aspect the plugin never writes, and the one
    the backend adds. Only to a flow the plugin has published: a flow GMS
    does not have yet is left alone, and the next emission or the backfill
    adds the domain, rather than created as a shell the plugin may never
    fill. Nothing here retires a flow.
    """
    urn = flow_urn(product)
    if urn is None:
        return FLOW_NO_PIPELINE
    if not writer.entity_exists("dataFlow", urn):
        logger.info("Airflow has not published the flow of data product %s yet; its domain waits", product.id)
        return FLOW_UNPUBLISHED
    writer.upsert_aspects("dataFlow", urn, {"domains": domains_aspect(product)})
    return FLOW_WRITTEN


def emit_product(writer: GmsWriter, product_id: str, action: str, *, retire_stale_ports: bool = True) -> bool:
    """The product and one logical dataset per port, with dependent entities retired on deletion.

    GMS is read before anything is written: the assets it lists are the ports
    of the previous emission, and once the row is deleted they are the only
    record of them. Deletion retires their contracts and assertions before the
    datasets and product. With ``retire_stale_ports`` off, nothing is read and
    the dataset of a removed or renamed port is left to the caller: the
    reconcile sweeps every stale dataset from its own listing, and a dataset
    retired twice would count twice.
    """
    urn = product_urn(product_id)
    if action == "deleted":
        dataset_urns = listed_assets(writer, urn)
        retire_contract_entities_for_datasets(writer, dataset_urns)
        for dataset_urn in dataset_urns:
            writer.soft_delete("dataset", dataset_urn)
        writer.soft_delete("dataProduct", urn)
        return True
    product = DataProduct.objects.select_related("domain").prefetch_related("tags").filter(id=product_id).first()
    if product is None:
        logger.info("Data product %s is gone before its emission ran", product_id)
        return False
    listed = listed_assets(writer, urn, flow_urn(product)) if retire_stale_ports else []
    ensure_platform(writer)
    external_url = portal_url(f"/data-products/{product.id}")
    # A logical dataset carries the domain and the owners of its product, so it
    # reads the same in DataHub search and on its own page.
    resolved_owners = owners(product)
    dataset_urns = []
    for dataset_urn, aspects, contract, port_name in logical_dataset_entries(
        product, description_text(product.description), external_url
    ):
        aspects["domains"] = domains_aspect(product)
        if resolved_owners:
            aspects["ownership"] = {"owners": resolved_owners}
        writer.upsert_aspects("dataset", dataset_urn, aspects)
        if "schemaMetadata" not in aspects:
            # A port that lost its contract keeps the old schema otherwise.
            writer.delete_aspect("dataset", dataset_urn, "schemaMetadata")
        else:
            emit_data_contract(writer, product, contract, port_name, dataset_urn)
        dataset_urns.append(dataset_urn)
    for orphan in listed:
        if orphan not in dataset_urns:
            # The port was removed or renamed; its dataset would stay in search otherwise.
            writer.soft_delete("dataset", orphan)
    writer.upsert_aspects(
        "dataProduct", urn, product_aspects(writer, product, dataset_urns, external_url, resolved_owners)
    )
    emit_flow(writer, product)
    return True


def emit_contract(writer: GmsWriter, contract_id: str, action: str) -> bool:
    """Re-emit products naming a contract, or retire their contract entities after deletion."""
    referencing = DataProduct.objects.filter(output_ports__contains=[{"dataContractId": str(contract_id)}])
    if action == "deleted":
        retired = set()
        for product in referencing:
            retired.update(contract_urns_for_product(product, contract_id))
        retire_contract_urns(writer, retired)
    written = [emit_product(writer, str(product.id), "updated") for product in referencing]
    return all(written)


def emit_domain(writer: GmsWriter, domain_id: str, action: str) -> bool:
    urn = domain_urn(domain_id)
    if action == "deleted":
        writer.soft_delete("domain", urn)
        return True
    domain = Domain.objects.filter(id=domain_id).first()
    if domain is None:
        logger.info("Domain %s is gone before its emission ran", domain_id)
        return False
    properties = {"name": domain.name, "description": domain.description or "", "customProperties": with_marker()}
    writer.upsert_aspects("domain", urn, {"domainProperties": properties, "status": {"removed": False}})
    return True


def emit_tag(writer: GmsWriter, tag_id: str, action: str) -> bool:
    if action == "deleted":
        logger.info("Tag %s was deleted; nothing deletes tags today and its entity stays", tag_id)
        return False
    tag = Tag.objects.filter(id=tag_id).first()
    if tag is None:
        logger.info("Tag %s is gone before its emission ran", tag_id)
        return False
    urn = claimed_tag_urn(writer, tag.name)
    if urn is None:
        return False
    writer.upsert_aspects("tag", urn, {"tagProperties": {"name": tag.name}, "status": {"removed": False}})
    return True


EMITTERS: Dict[str, Callable[[GmsWriter, str, str], bool]] = {
    "product": emit_product,
    "contract": emit_contract,
    "domain": emit_domain,
    "tag": emit_tag,
}


def handle(kind: str, entity_id: str, action: str) -> None:
    """The metadata hook handler: one entity per call, best effort."""
    emit = EMITTERS.get(kind)
    if emit is None:
        logger.debug("No DataHub emitter for %s yet", kind)
        return
    writer = GmsWriter()
    if not writer.is_configured:
        logger.warning("DataHub emission of %s %s skipped: no GMS address or credential is configured", kind, entity_id)
        return
    try:
        emit(writer, entity_id, action)
    except DataHubError as exc:
        logger.warning("DataHub emission of %s %s %s failed: %s", kind, entity_id, action, exc)
