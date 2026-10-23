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

``can_set_embedded on Dashboard`` is Admin-only out of the box, so
non-admin portal users could not open a dashboard embedded in SpeedyMesh. The
second migration grants it to the portal-facing roles.
"""
import logging
import os

from flask_appbuilder.security.sqla.models import Role
from superset import db, security_manager

from config.api.api import ensure_base_perms
from config.auth.consumer_roles import consumer_role_name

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


def _clickhouse_datasets(database_id):
    from superset.connectors.sqla.models import SqlaTable

    return db.session.query(SqlaTable).filter_by(database_id=database_id).all()


def grant_missing_consumer_access(dry_run=False):
    """Give every ClickHouse dataset its own ``{dataset}_consumer``
    role with a ``datasource_access`` grant.

    Repair existing datasets that lack a consumer role or datasource grant,
    so dashboard visibility follows the product access policy.

    Idempotent, same shape as ``migrate_consumer_roles_to_clickhouse``: one
    dataset failing is logged and skipped, never aborts the run, and a
    dataset whose role already holds exactly this grant is left untouched.
    """
    summary = {"datasets": 0, "roles_created": 0, "granted": 0, "already_granted": 0, "errors": 0}

    ch_db = _clickhouse_database()
    if ch_db is None:
        logger.warning(
            "SPEED-651 migration skipped: ClickHouse connection %r not found",
            os.getenv("SUPERSET_SPEEDYMESH_DB_NAME", "SpeedyMesh ClickHouse"),
        )
        summary["skipped_no_clickhouse_connection"] = True
        return summary

    for dataset in _clickhouse_datasets(ch_db.id):
        summary["datasets"] += 1
        # Each dataset is committed independently so one transient failure
        # skips only that dataset — logged loudly — and the rest still repair.
        try:
            role_name = consumer_role_name(dataset.table_name)
            role = security_manager.find_role(role_name)
            if role is None:
                role = security_manager.add_role(role_name)
                if role is None:
                    summary["errors"] += 1
                    logger.error("SPEED-651: could not create role %s", role_name)
                    continue
                summary["roles_created"] += 1

            ensure_base_perms(role)
            perm_view = security_manager.add_permission_view_menu(
                "datasource_access", dataset.get_perm()
            )
            if perm_view in role.permissions:
                summary["already_granted"] += 1
                if dry_run:
                    db.session.rollback()
                continue
            role.permissions.append(perm_view)

            if dry_run:
                db.session.rollback()
            else:
                db.session.commit()
            summary["granted"] += 1
            logger.info("SPEED-651: granted %s -> %s", role_name, dataset.get_perm())
        except Exception:  # noqa: BLE001 — fail loud per dataset, never abort the run
            db.session.rollback()
            summary["errors"] += 1
            logger.exception(
                "SPEED-651: skipping dataset %s after error",
                getattr(dataset, "table_name", "?"),
            )
            continue

    logger.info(
        "SPEED-651 consumer-access repair: datasets=%s roles_created=%s granted=%s "
        "already_granted=%s errors=%s dry_run=%s",
        summary["datasets"],
        summary["roles_created"],
        summary["granted"],
        summary["already_granted"],
        summary["errors"],
        dry_run,
    )
    return summary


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


# Permissions the portal's embedded-dashboard flow needs. Both are Admin-only
# out of the box (SupersetSecurityManager.ADMIN_ONLY_PERMISSIONS):
#   can_set_embedded      -> backend enables embedding (POST /dashboard/{id}/embedded)
#   can_grant_guest_token -> backend mints the guest token the embed SDK uses
EMBED_PERMISSIONS = (
    ("can_set_embedded", "Dashboard"),
    ("can_grant_guest_token", "SecurityRestApi"),
)
# Portal-facing roles. "Public" is deliberately excluded — it is the anonymous
# role, and granting it here would let unauthenticated callers enable embedding.
EMBED_PORTAL_ROLES = ("Alpha", "Gamma")


def grant_dashboard_embed_to_portal_roles(dry_run=False):
    """let non-admin portal users view dashboards embedded in SpeedyMesh.

    The portal's ``/dashboards/[id]`` page asks the backend to enable embedding
    (``POST /dashboard/{id}/embedded`` -> ``can_set_embedded on Dashboard``) and
    to mint a guest token for the embed SDK (``POST /security/guest_token/`` ->
    ``can_grant_guest_token on SecurityRestApi``). Both are Admin-only out of the
    box (``SupersetSecurityManager.ADMIN_ONLY_PERMISSIONS``), so Alpha and Gamma
    users got a 403 and the embed never mounted, leaving a blank page.

    This does not widen *which* dashboards anyone can reach: Superset still
    enforces ``can_read on Dashboard`` on the embed request, the portal still
    requires the ``dashboard:read`` Keycloak scope plus team/org membership, and
    the backend controls the guest-token payload (resources + empty RLS).

    MUST run *after* ``superset init``: ``sync_role_definitions`` assigns
    ``role.permissions`` wholesale, so every boot drops these grants again. The
    function is idempotent, and re-running it on each boot is the repair.
    """
    summary = {"granted": 0, "already_present": 0, "missing_roles": [], "errors": 0}

    perm_views = []
    for perm_name, view_menu in EMBED_PERMISSIONS:
        pv = security_manager.add_permission_view_menu(perm_name, view_menu)
        if pv is None:
            logger.warning(
                "SPEED-903: permission %s on %s not found — skipping it",
                perm_name,
                view_menu,
            )
            continue
        perm_views.append((pv, perm_name, view_menu))
    if not perm_views:
        summary["skipped_no_permission"] = True
        return summary

    for role_name in EMBED_PORTAL_ROLES:
        # Each role is committed independently so one transient failure skips
        # only that role — logged loudly — and the rest still get the grant.
        try:
            role = security_manager.find_role(role_name)
            if role is None:
                summary["missing_roles"].append(role_name)
                logger.debug("SPEED-903: skip %s — role does not exist", role_name)
                continue

            changed = False
            for pv, perm_name, view_menu in perm_views:
                if pv in role.permissions:
                    summary["already_present"] += 1
                    continue
                role.permissions.append(pv)
                summary["granted"] += 1
                changed = True
                logger.info(
                    "SPEED-903: granting %s -> %s on %s",
                    role_name,
                    perm_name,
                    view_menu,
                )

            if not changed:
                continue
            if dry_run:
                db.session.rollback()
            else:
                db.session.commit()
        except Exception:  # noqa: BLE001 — fail loud per role, never abort the run
            db.session.rollback()
            summary["errors"] += 1
            logger.exception("SPEED-903: skipping role %s after error", role_name)
            continue

    logger.info(
        "SPEED-903 dashboard-embed grant: granted=%s already_present=%s "
        "missing_roles=%s errors=%s dry_run=%s",
        summary["granted"],
        summary["already_present"],
        summary["missing_roles"],
        summary["errors"],
        dry_run,
    )
    return summary


def validate_guest_token_dashboard_access(payload):
    """ close the guest-token authorization gap opened by
    ``EMBED_PERMISSIONS`` above.

    Granting ``can_grant_guest_token on SecurityRestApi`` to Alpha/Gamma lets
    any portal user call ``POST /security/guest_token/`` directly — not just
    through the backend's ``GuestTokenApi``, which pre-checks visibility with
    the caller's own token before minting. Superset's own
    ``validate_guest_token_resources`` (security/manager.py) only checks that
    the dashboard *exists*, not that the caller can see it, so that direct
    call mints a valid token for any dashboard id, including ones the caller
    has no access to in the portal.

    Wired in as ``GUEST_TOKEN_VALIDATOR_HOOK`` (superset_config.py), Superset
    calls this for every guest-token request, regardless of caller, before
    minting. It re-applies the same visibility check ``set_embedded`` already
    enforces for enabling embedding (``raise_for_access(dashboard=...)``) to
    each dashboard resource in the payload. Returning False maps to an HTTP
    400 from the guest-token endpoint.

    The portal (and Superset's own official embedding pattern) sends the
    *embedded-dashboard* uuid here, not the dashboard's own id/slug/uuid:
    enabling embedding creates a separate ``EmbeddedDashboard`` row with its
    own generated uuid, unrelated to ``Dashboard.id``/``Dashboard.uuid``. A
    plain ``Dashboard.get(resource_id)`` never matches that value and would
    reject every real embed. Resolve it via ``EmbeddedDashboardDAO`` first,
    falling back to ``Dashboard.get`` for a caller that sends a plain
    dashboard id/slug instead (which Superset's own guest-token minting also
    accepts).
    """
    from superset.daos.dashboard import EmbeddedDashboardDAO
    from superset.exceptions import SupersetSecurityException
    from superset.models.dashboard import Dashboard

    for resource in payload.get("resources", []):
        if resource.get("type") != "dashboard":
            continue
        resource_id = str(resource.get("id"))
        try:
            embedded = EmbeddedDashboardDAO.find_by_id(resource_id)
        except (ValueError, TypeError):
            # resource_id is not a well-formed uuid — fall through to id/slug.
            embedded = None
        dashboard = embedded.dashboard if embedded is not None else Dashboard.get(resource_id)
        if dashboard is None:
            return False
        try:
            security_manager.raise_for_access(dashboard=dashboard)
        except SupersetSecurityException:
            return False
    return True
