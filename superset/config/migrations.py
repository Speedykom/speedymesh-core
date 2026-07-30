"""One-off, idempotent data migrations for the SpeedyMesh Superset image.

SPEED-730 / SPEED-651: after the Druid -> ClickHouse migration (SPEED-464/611)
the per-product ``{product}_consumer`` roles were never re-pointed. They still
hold a ``datasource_access`` permission on the removed Druid dataset
(``[Apache Druid].[<product>](id:N)``) instead of the live ClickHouse dataset,
so every non-owner consumer gets 403 on the ClickHouse-backed dashboards.

The grant endpoint (``config/api/api.py``) is already correct for *new* products
(it resolves the real dataset and uses ``dataset.get_perm()``). This migration
repairs *existing* installs: for each consumer role, it grants the real
ClickHouse dataset permission and drops the stale Druid one. It is idempotent
(safe to run on every boot) and never touches non-consumer roles.
"""
import logging
import os

from flask_appbuilder.security.sqla.models import Role
from superset import db, security_manager

from config.api.api import ensure_base_perms

logger = logging.getLogger(__name__)

CONSUMER_SUFFIX = "_consumer"
DRUID_PERM_PREFIX = "[Apache Druid]."


def _clickhouse_database():
    """The Superset Database row for the SpeedyMesh ClickHouse connection."""
    from superset.models.core import Database

    name = os.getenv("SUPERSET_SPEEDYMESH_DB_NAME", "SpeedyMesh ClickHouse")
    return db.session.query(Database).filter_by(database_name=name).first()


def _clickhouse_dataset(product, database_id):
    """The ClickHouse SqlaTable for a product, matched by table name AND
    connection (mirrors the SPEED-701 disambiguation — never by name alone)."""
    from superset.connectors.sqla.models import SqlaTable

    return (
        db.session.query(SqlaTable)
        .filter_by(table_name=product, database_id=database_id)
        .first()
    )


def migrate_consumer_roles_to_clickhouse(dry_run=False):
    """Re-point every ``{product}_consumer`` role from the removed Druid dataset
    to the live ClickHouse dataset. Returns a summary dict.

    Idempotent: a role already holding the ClickHouse permission and no Druid
    permission is left untouched. Roles whose ClickHouse dataset does not exist
    yet (product not ingested) are skipped, not failed.
    """
    summary = {
        "granted": 0,
        "druid_removed": 0,
        "skipped_no_dataset": 0,
        "errors": 0,
        "roles": 0,
    }

    ch_db = _clickhouse_database()
    if ch_db is None:
        logger.warning(
            "SPEED-730 migration skipped: ClickHouse connection %r not found",
            os.getenv("SUPERSET_SPEEDYMESH_DB_NAME", "SpeedyMesh ClickHouse"),
        )
        summary["skipped_no_clickhouse_connection"] = True
        return summary

    # Escape the "_" in "_consumer" — in SQL LIKE it is a single-char wildcard,
    # so an unescaped "%_consumer" would also match e.g. "Xconsumer".
    roles = (
        db.session.query(Role)
        .filter(Role.name.like(f"%\\{CONSUMER_SUFFIX}", escape="\\"))
        .all()
    )
    for role in roles:
        summary["roles"] += 1
        # Each role is committed independently so one transient failure (a
        # replica race on add_permission_view_menu, a commit deadlock) skips
        # only that role — logged loudly — and the rest still migrate. The
        # migration is idempotent, so a skipped role is retried on the next run.
        try:
            product = role.name[: -len(CONSUMER_SUFFIX)]

            dataset = _clickhouse_dataset(product, ch_db.id)
            if dataset is None:
                summary["skipped_no_dataset"] += 1
                logger.debug(
                    "SPEED-730: skip %s — no ClickHouse dataset for %r",
                    role.name,
                    product,
                )
                continue

            # Grant the real ClickHouse dataset permission (idempotent).
            ensure_base_perms(role)
            ch_perm = dataset.get_perm()
            perm_view = security_manager.add_permission_view_menu(
                "datasource_access", ch_perm
            )
            granted_here = False
            if perm_view not in role.permissions:
                role.permissions.append(perm_view)
                granted_here = True

            # Drop the stale Druid datasource_access permission for THIS product.
            druid_marker = f"{DRUID_PERM_PREFIX}[{product}]"
            removed_here = 0
            for pv in list(role.permissions):
                perm = getattr(pv, "permission", None)
                view_menu = getattr(pv, "view_menu", None)
                if (
                    perm is not None
                    and view_menu is not None
                    and perm.name == "datasource_access"
                    and view_menu.name.startswith(druid_marker)
                ):
                    role.permissions.remove(pv)
                    removed_here += 1

            if dry_run:
                db.session.rollback()
            else:
                db.session.commit()

            summary["granted"] += int(granted_here)
            summary["druid_removed"] += removed_here
            if granted_here:
                logger.info("SPEED-730: granted %s -> %s", role.name, ch_perm)
        except Exception:  # noqa: BLE001 — fail loud per role, never abort the run
            db.session.rollback()
            summary["errors"] += 1
            logger.exception("SPEED-730: skipping role %s after error", role.name)
            continue

    logger.info(
        "SPEED-730 consumer-role migration: roles=%s granted=%s druid_removed=%s "
        "skipped_no_dataset=%s errors=%s dry_run=%s",
        summary["roles"],
        summary["granted"],
        summary["druid_removed"],
        summary["skipped_no_dataset"],
        summary["errors"],
        dry_run,
    )
    return summary
