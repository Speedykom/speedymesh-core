"""Access rules, secret handling and the run-time view of saved connections."""

import json
import logging
import uuid
from urllib.parse import urlsplit

from django.conf import settings
from django.db.models import Count, Q
from django.utils import timezone

from utils.aead import decrypt_text, encrypt_text
from utils.keycloak_auth import get_current_user_teams, get_keycloak_admin, get_recorded_team_admin_id
from utils.ssrf_guard import HostResolutionError, UnsafeURLError, assert_hostname_resolves_publicly

from .connectors import get_connector
from .connectors.adhmat import standard_https_port
from .models import Connection

logger = logging.getLogger(__name__)

# A pipeline names the saved connection it reads through in a parameter of
# this name (a suffix allows several: SPEEDYMESH_CONNECTION_ID_LAB). Airflow
# resolves every such parameter before a run.
CONNECTION_PARAMETER = "SPEEDYMESH_CONNECTION_ID"

# Every Hop variable a connection provides starts with this. Each connection
# gets its own names (SM_CONN_<key>_USERNAME), so a Hop Web workspace can hold
# all of a user's connections at once and a pipeline reads exactly its own.
VARIABLE_PREFIX = "SM_CONN_"


def variable_key(connection_id):
    """A short, stable key for a connection's Hop variable names."""
    return uuid.UUID(str(connection_id)).hex[:8].upper()


def variable_name(connection_id, generic_name):
    """``SM_CONN_USERNAME`` -> ``SM_CONN_1A2B3C4D_USERNAME`` for this connection."""
    return f"{VARIABLE_PREFIX}{variable_key(connection_id)}_{generic_name[len(VARIABLE_PREFIX) :]}"


def connection_variables(connection):
    """The Hop variables of one connection, under its own names. Holds secrets."""
    connector = get_connector(connection.connector_type)
    if connector is None:
        return {}
    generic = connector.hop_variables(values_of(connection))
    return {variable_name(connection.id, name): value for name, value in generic.items()}


def workspace_variables(user_id):
    """Every connection variable ``user_id`` may use, for their Hop Web workspace."""
    variables = {}
    for connection in visible_to(user_id, teams_of(user_id)):
        try:
            validate_runtime_connection(connection)
            variables.update(connection_variables(connection))
        except UnsafeURLError:
            logger.warning(
                "ADHMAT connection %s is refused by the current allowlist or resolves to a private address; "
                "skipped for the Hop workspace",
                connection.id,
            )
        except Exception:
            logger.exception("Connection %s could not be read for the Hop workspace; skipped", connection.id)
    return variables


def secret_context(connection_id):
    # Bound to the row: an envelope copied onto another connection fails to decrypt.
    return f"connection.secret:{connection_id}"


def write_secrets(connection, secrets):
    connection.secret = (
        encrypt_text(json.dumps(secrets, sort_keys=True), context=secret_context(connection.id)) if secrets else ""
    )


def read_secrets(connection):
    if not connection.secret:
        return {}
    return json.loads(decrypt_text(connection.secret, context=secret_context(connection.id)))


def values_of(connection):
    """Every setting of ``connection``, secrets included. Never send this to a browser."""
    return {**(connection.config or {}), **read_secrets(connection)}


def teams_of(user_id):
    """The Keycloak teams ``user_id`` belongs to, as {id: name}."""
    try:
        teams = get_current_user_teams(str(user_id))
    except Exception:
        logger.exception("Could not read the teams of a user; treating them as in no team")
        return {}
    return {str(team.get("id")): team.get("name") or "" for team in teams or [] if team.get("id")}


def visible_to(user_id, team_ids):
    return Connection.objects.filter(
        Q(scope=Connection.SCOPE_USER, owner_id=user_id) | Q(scope=Connection.SCOPE_TEAM, team_id__in=list(team_ids))
    )


def get_visible(user_id, connection_id, team_ids=None):
    """The connection if ``user_id`` may see, use and edit it, else None."""
    if team_ids is None:
        team_ids = teams_of(user_id)
    try:
        return visible_to(user_id, team_ids).get(id=connection_id)
    except (Connection.DoesNotExist, ValueError):
        return None


def may_change_address(user_id, connection):
    """Whether ``user_id`` may point ``connection`` at another server.

    Moving the address moves every pipeline built on the connection, other
    team members' too, so only its creator or the team's recorded
    administrator may. Anything that can't be established denies.
    """
    if str(connection.created_by) == str(user_id):
        return True
    if connection.scope != Connection.SCOPE_TEAM or not connection.team_id:
        return False
    try:
        team = get_keycloak_admin().get_group(connection.team_id)
    except Exception:
        logger.warning("Could not read team %s to check its administrator", connection.team_id, exc_info=True)
        return False
    return str(get_recorded_team_admin_id(team or {}) or "") == str(user_id)


def usage_counts(connection_ids):
    from pipeline.models import Pipeline

    rows = (
        Pipeline.objects.filter(connection_id__in=list(connection_ids)).values("connection_id").annotate(n=Count("id"))
    )
    return {str(row["connection_id"]): row["n"] for row in rows}


def serialize(connection, used_by=0):
    connector = get_connector(connection.connector_type)
    secret_keys = sorted(read_secrets_keys(connection))
    return {
        "id": str(connection.id),
        "name": connection.name,
        "description": connection.description,
        "type": connection.connector_type,
        "typeLabel": connector.label if connector else connection.connector_type,
        "category": connector.category if connector else "",
        "summary": connector.summary(connection.config or {}) if connector else "",
        "config": connection.config or {},
        "secretsSet": secret_keys,
        "scope": connection.scope,
        "teamId": connection.team_id or None,
        "teamName": connection.team_name or None,
        "ownerId": str(connection.owner_id),
        "createdBy": str(connection.created_by),
        "updatedBy": str(connection.updated_by) if connection.updated_by else None,
        "createdAt": connection.created_at.isoformat() if connection.created_at else None,
        "updatedAt": connection.updated_at.isoformat() if connection.updated_at else None,
        "lastTest": {
            "ok": connection.last_test_ok,
            "message": connection.last_test_message,
            "at": connection.last_tested_at.isoformat() if connection.last_tested_at else None,
        },
        "usedBy": used_by,
    }


def read_secrets_keys(connection):
    """Which secret fields are set, without exposing their values."""
    try:
        return set(read_secrets(connection))
    except Exception:
        logger.warning("Saved secrets of connection %s could not be read", connection.id)
        return set()


# What a test keeps about the server it reached (connectors' TestResult.details).
SERVER_DETAILS = ("version", "systemName", "fhirVersion", "software")


def record_test(connection, result):
    connection.last_test_ok = result.ok
    connection.last_test_message = result.message
    connection.last_tested_at = timezone.now()
    details = result.details if result.ok else {}
    connection.last_test_server = {key: details[key] for key in SERVER_DETAILS if details.get(key)}
    connection.save(update_fields=["last_test_ok", "last_test_message", "last_tested_at", "last_test_server"])


def validate_runtime_connection(connection):
    """Refuse an ADHMAT connection whose publisher is no longer allowed.

    Other connector types retain their current runtime behaviour; their
    equivalent revalidation is tracked separately.
    """
    if connection.connector_type != "adhmat":
        return
    base_url = (connection.config or {}).get("base_url") or ""
    parsed = urlsplit(base_url)
    allowed_hosts = {str(host).strip().lower() for host in settings.ADHMAT_ALLOWED_HOSTS}
    if "*" in allowed_hosts:
        raise UnsafeURLError("ADHMAT_ALLOWED_HOSTS requires explicit publisher hostnames; '*' is refused.")
    hostname = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not standard_https_port(base_url) or hostname not in allowed_hosts:
        raise UnsafeURLError("This ADHMAT publisher is not in ADHMAT_ALLOWED_HOSTS.")
    # A host that now resolves to a private address is refused. A lookup that
    # fails for a moment is not: it says nothing about where the host points,
    # and the run then fails with the resolution error itself instead of
    # reporting a connection that was taken away.
    try:
        assert_hostname_resolves_publicly(hostname)
    except HostResolutionError:
        logger.warning("ADHMAT publisher of connection %s could not be resolved right now", connection.id)


def runtime_bundle(user_id, connection_ids):
    """The Hop variables a pipeline run of ``user_id`` needs.

    ``connection_ids`` are the connections the pipeline file names. One the
    user can no longer use (left the team, connection deleted) is reported in
    ``missing`` instead of being silently skipped, so the run fails with a
    clear message rather than with an authentication error from the source.
    """
    team_ids = teams_of(user_id)
    variables, missing = {}, []
    for connection_id in connection_ids:
        connection = get_visible(user_id, connection_id, team_ids)
        connector = get_connector(connection.connector_type) if connection else None
        if connector is None:
            missing.append(str(connection_id))
            continue
        try:
            validate_runtime_connection(connection)
        except UnsafeURLError:
            missing.append(str(connection_id))
            continue
        # The shared names serve old general-purpose pipelines. ADHMAT was
        # introduced after per-connection names and must never put its bearer
        # credential into the shared namespace, where another connection can
        # overwrite only the address and create a mixed credential set.
        if connector.type != "adhmat":
            variables.update(connector.hop_variables(values_of(connection)))
        variables.update(connection_variables(connection))
    return {"variables": variables, "missing": missing}
