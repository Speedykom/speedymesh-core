"""A data product's conformity badge: what it says, and the facts behind it.

A product whose pipeline reads a saved DHIS2 or FHIR connection gets a badge.
It is "conformant" when, as of its latest contract validation:

- the server was verified: the connection was tested then and answered;
- the source is unchanged: the pipeline still reads it the way it did when
  it was created (pipeline/conformity.py's fingerprint);
- the contract checks the standard's identifiers (the identifier checks the
  contract editor adds: DHIS2 UIDs and ISO periods, FHIR ids);
- and the latest run passed those checks.

Otherwise it is a "source" badge, with the item that is missing. The flat
output is not "DHIS2" or "FHIR" itself; the badge says where the data comes
from and that its identifiers were kept, no more.
"""

import logging
import threading

from django.db import connection, transaction
from django.utils import timezone

from connection import services as connection_services
from connection.connectors import get_connector
from connection.models import Connection
from data_contract.quality import TEMPLATE_PROPERTY, get_custom_property, iter_quality_rules
from pipeline import conformity as pipeline_conformity
from pipeline import template_fill
from pipeline.models import Pipeline
from utils.minio import client as minio_client

logger = logging.getLogger(__name__)

# The standard each connection template reads.
STANDARDS = {
    **{name: "dhis2" for name in template_fill.DHIS2_TEMPLATES},
    template_fill.FHIR_TEMPLATE: "fhir",
}

# The identifier checks a conformant contract carries: (column, check), the
# check named by the rule's speedymesh.template (identifier-checks.ts).
IDENTIFIER_CHECKS = {
    "dhis2": (("data_id", "dhis2-uid"), ("orgunit_id", "dhis2-uid"), ("period", "dhis2-period")),
    "fhir": (("id", "fhir-id"), ("resource_type", "fhir-resource-type")),
}


def _item(key, ok, **detail):
    return {"key": key, "ok": bool(ok), **detail}


def _pipeline_of(product):
    try:
        owner_id = product.owner_id
    except Exception:
        return None
    return Pipeline.objects.filter(owner_id=owner_id, name=product.data_pipeline).first()


def _server_item(pipeline):
    """Test the pipeline's connection now, as the badge is computed.

    The connection's own "last test" is left alone: that is what its owner
    last saw when testing it.
    """
    connection = Connection.objects.filter(id=pipeline.connection_id).first()
    if connection is None:
        return _item("server", False, reason="connection_missing")
    connector = get_connector(connection.connector_type)
    try:
        result = connector.test(connection_services.values_of(connection))
    except Exception:
        logger.warning("Could not test connection %s for a conformity badge", connection.id)
        return _item("server", False, reason="test_failed", connection=connection.name)
    if not result.ok:
        return _item("server", False, reason="test_failed", connection=connection.name)
    server = {key: result.details[key] for key in connection_services.SERVER_DETAILS if result.details.get(key)}
    return _item("server", True, connection=connection.name, server=server)


def _source_item(pipeline):
    """Whether the pipeline still reads its source as when it was created.

    Without a fingerprint from its creation (a pipeline from before they were
    kept, or one whose file couldn't be read then) there is nothing to
    compare with: the source is not verified, rather than taken as it is now.
    """
    if not pipeline.source_fingerprint:
        return _item("source", False, reason="no_reference", pipeline=pipeline.name)
    try:
        current = pipeline_conformity.source_fingerprint(
            minio_client.get_object("pipelines", pipeline.minio_path).read()
        )
    except Exception:
        logger.warning("Could not read pipeline %s for a conformity badge", pipeline.id)
        return _item("source", False, reason="unreadable", pipeline=pipeline.name)
    return _item("source", current == pipeline.source_fingerprint, pipeline=pipeline.name)


def _identifier_items(standard, schema, checks):
    required = IDENTIFIER_CHECKS[standard]
    in_contract = {
        (location.field, get_custom_property(location.rule, TEMPLATE_PROPERTY))
        for location in iter_quality_rules(schema or {})
    }
    missing = [column for column, check in required if (column, check) not in in_contract]
    results = {(c.get("field"), c.get("template")): c.get("result") for c in checks or [] if c.get("template")}
    failed = [column for column, check in required if results.get((column, check)) != "passed"]
    return [
        _item("contract", not missing, missing=missing),
        _item("run", not missing and not failed, failed=[] if missing else failed),
    ]


def assess(product, schema, checks):
    """The badge for ``product`` after a validation of ``schema`` gave ``checks``, or None."""
    pipeline = _pipeline_of(product)
    standard = STANDARDS.get(pipeline.template) if pipeline else None
    if not standard or not pipeline.connection_id:
        return None
    items = [_server_item(pipeline), _source_item(pipeline), *_identifier_items(standard, schema, checks)]
    return {
        "standard": standard,
        "level": "conformant" if all(item["ok"] for item in items) else "source",
        "checkedAt": timezone.now().isoformat(),
        "items": items,
    }


def update(product, schema, checks):
    """Recompute ``product``'s badge. Never fails the validation that calls it."""
    try:
        badge = assess(product, schema, checks)
    except Exception:
        logger.exception("Could not compute the conformity badge of product %s", product.id)
        return
    if badge is None and product.conformity is None:
        return
    product.conformity = badge
    product.save(update_fields=["conformity"])


def _update_by_id(product_id, schema, checks):
    from .models import DataProduct

    try:
        product = DataProduct.objects.filter(id=product_id).first()
        if product is not None:
            update(product, schema, checks)
    finally:
        # This thread's own connection, given back as core/hooks.py does; one
        # still inside a transaction (a test running it inline) is not ours.
        if not connection.in_atomic_block:
            connection.close()


def update_later(product, schema, checks):
    """Recompute ``product``'s badge once the validation is saved, off the
    request: the connection test can take seconds, and the MinIO webhook
    that runs validations shouldn't wait for it."""
    product_id = product.id
    transaction.on_commit(
        lambda: threading.Thread(target=_update_by_id, args=(product_id, schema, checks), daemon=True).start()
    )


def for_viewer(product, user_id):
    """The badge as ``user_id`` may see it: with its evidence (connection,
    server) for the product's team, the standard and the level for others."""
    badge = product.conformity or {}
    if not badge.get("standard"):
        return None
    members = {str(m.get("id")) for m in (product.team or {}).get("members") or [] if m and m.get("id")}
    if user_id and str(user_id) in members:
        return badge
    return {"standard": badge["standard"], "level": badge["level"]}


def clear_for_pipeline(owner_id, pipeline_name):
    """Drop the badge of ``owner_id``'s products on a pipeline being deleted."""
    from .models import DataProduct

    for product in DataProduct.objects.filter(data_pipeline=pipeline_name, conformity__isnull=False):
        try:
            owned = product.owner_id == str(owner_id)
        except Exception:
            owned = False
        if owned:
            product.conformity = None
            product.save(update_fields=["conformity"])
