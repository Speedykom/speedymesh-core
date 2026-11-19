"""The ``team`` JSON, ``organization`` text and ``data_pipeline`` text columns of ``dataproduct_dataproduct``.

Migration 0030 took them out of the model but left them in the table, because the slot
serving the previous release still reads them during a deploy overlap or after a rollback.
New code keeps writing them (``write``, ``write_pipeline``) so that slot can read the products it
creates, and ``rows`` reads them for the commands that resolve links from them. Nothing else should use these columns. Drop this module with them.
"""

import json
from types import SimpleNamespace

from django.db import connection

TABLE = "dataproduct_dataproduct"
LINK_COLUMNS = ("team_id", "owner_id", "pipeline_id")


def write(product_id, team, organization):
    """Set the legacy columns of one product: ``team`` is the ``{id, name, members}`` dict."""
    with connection.cursor() as cursor:
        cursor.execute(
            "UPDATE dataproduct_dataproduct SET team = %s::jsonb, organization = %s WHERE id = %s",
            [json.dumps(team or {}), organization or "", str(product_id)],
        )


def write_pipeline(product_id, name):
    """Set the legacy ``data_pipeline`` name of one product (the linked pipeline's name, or empty)."""
    with connection.cursor() as cursor:
        cursor.execute(
            "UPDATE dataproduct_dataproduct SET data_pipeline = %s WHERE id = %s", [name or "", str(product_id)]
        )


def product_ids_naming(owner_id, stem):
    """Ids of the owner's products whose legacy ``data_pipeline`` text names ``stem``, with or
    without ``.hpl``: products from before the link existed, whose pipeline may not exist."""
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT id FROM dataproduct_dataproduct WHERE owner_id = %s AND btrim(data_pipeline) IN (%s, %s)",
            [str(owner_id), stem, f"{stem}.hpl"],
        )
        return [row[0] for row in cursor.fetchall()]


def _columns(cursor):
    return {column.name for column in connection.introspection.get_table_description(cursor, TABLE)}


def rows():
    """Every product as ``(pk, name, team dict, organization, data_pipeline, team_id, owner_id,
    pipeline_id)``, ordered by name.

    A link column reads as ``None`` while the table is still before the migration that adds it,
    so the checks that run ahead of the deploy work on the previous release's schema."""
    with connection.cursor() as cursor:
        present = _columns(cursor)
        links = ", ".join(name if name in present else f"NULL AS {name}" for name in LINK_COLUMNS)
        cursor.execute(
            f"SELECT id, name, team, organization, data_pipeline, {links} FROM {TABLE} ORDER BY name"  # noqa: S608
        )
        fetched = cursor.fetchall()
    result = []
    for pk, name, team, organization, data_pipeline, team_id, owner_id, pipeline_id in fetched:
        if isinstance(team, str):
            try:
                team = json.loads(team)
            except ValueError:
                team = {}
        result.append(
            SimpleNamespace(
                pk=pk,
                name=name,
                team=team if isinstance(team, dict) else {},
                organization=organization,
                data_pipeline=data_pipeline,
                team_id=team_id,
                owner_id=owner_id,
                pipeline_id=pipeline_id,
            )
        )
    return result
