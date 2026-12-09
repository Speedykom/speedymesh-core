# custom/api.py
import logging
import os
from datetime import datetime

import redis
from flask import Blueprint, request, jsonify
from flask_appbuilder.security.sqla.models import Role
from superset import db, security_manager
from superset.extensions import csrf

from config.auth import consumer_role_freshness
from config.auth.consumer_roles import consumer_role_name
from config.keycloak_utils import fetch_keycloak_openid_internal

logger = logging.getLogger(__name__)
api_bp = Blueprint('api', __name__)

""" 
Can use create_engine, superset.db or security_manager etc for deeper access to superset's internals
and expose to /custom/ api.  
"""
@api_bp.route('/test')
def test():
    return jsonify(message="custom superset api works!")

@api_bp.route("/list-roles", methods=["GET"])
def list_roles():
    try:
        roles = db.session.query(Role).all()
        result = [{"id": role.id, "name": role.name} for role in roles]
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


def _audit_grant(outcome, actor="anonymous", dataset_id=None, reason=""):
    log = logger.info if outcome == "granted" else logger.warning
    log(
        "Dataset permission grant outcome=%s actor=%s dataset_id=%s reason=%s",
        outcome,
        actor,
        dataset_id,
        reason,
    )


def _get_provisioning_identity():
    return _get_service_identity(os.getenv("AIRFLOW_KEYCLOAK_CLIENT_ID"), _audit_grant)


def _get_service_identity(expected_client_id, audit):
    """Accept only a bearer token of the given client's own service account."""
    if not expected_client_id:
        audit("denied", reason="provisioning_identity_not_configured")
        return None, (
            jsonify({"error": "Provisioning identity is not configured"}),
            503,
        )

    auth_header = request.headers.get("Authorization", "").split()
    if len(auth_header) != 2 or auth_header[0].lower() != "bearer":
        audit("denied", reason="missing_bearer_token")
        return None, (jsonify({"error": "Authentication required"}), 401)

    try:
        keycloak = fetch_keycloak_openid_internal()
        token_info = keycloak.introspect(auth_header[1])
    except Exception:
        audit("denied", reason="token_validation_failed")
        return None, (jsonify({"error": "Invalid bearer token"}), 401)

    if not isinstance(token_info, dict) or not token_info.get("active"):
        audit("denied", reason="inactive_bearer_token")
        return None, (jsonify({"error": "Invalid bearer token"}), 401)

    token_client_id = token_info.get("client_id") or token_info.get("azp")
    token_username = token_info.get("username") or token_info.get(
        "preferred_username"
    )
    actor = token_info.get("sub") or token_username or "unknown"
    # Keycloak stores service account usernames in lowercase.
    if (
        token_client_id != expected_client_id
        or str(token_username or "").lower()
        != f"service-account-{expected_client_id}".lower()
    ):
        audit("denied", actor=actor, reason="unauthorized_identity")
        return None, (jsonify({"error": "Insufficient permission"}), 403)

    return {"actor": actor}, None


def _find_dataset(dataset_id):
    from superset.connectors.sqla.models import SqlaTable

    return db.session.get(SqlaTable, dataset_id)


def _is_positive_int(value):
    return isinstance(value, int) and not isinstance(value, bool) and value >= 1


def ensure_base_perms(role: Role) -> None:
    """
    Ensure the role has base consumer permissions.
    """
    perm_view = security_manager.add_permission_view_menu("can_samples", "Datasource")
    if perm_view not in role.permissions:
        role.permissions.append(perm_view)


@api_bp.route("/grant-dataset-access", methods=["POST"])
def grant_dataset_access():
    """
    Grant the canonical consumer role access to an existing Superset dataset,
    and optionally add its owner as a member of that role so their data
    access does not wait for a Superset login to sync it from Keycloak
    (SPEED-651).
    """
    identity, auth_error = _get_provisioning_identity()
    if auth_error:
        return auth_error

    data = request.get_json(silent=True)
    if (
        not isinstance(data, dict)
        or "dataset_id" not in data
        or set(data) - {"dataset_id", "owner_id"}
    ):
        _audit_grant(
            "denied",
            actor=identity["actor"],
            reason="invalid_payload",
        )
        return (
            jsonify({"error": "dataset_id is required; owner_id is the only other accepted field"}),
            400,
        )

    dataset_id = data["dataset_id"]
    if not _is_positive_int(dataset_id):
        _audit_grant(
            "denied",
            actor=identity["actor"],
            dataset_id=dataset_id,
            reason="invalid_dataset_id",
        )
        return jsonify({"error": "dataset_id must be a positive integer"}), 400

    owner_id = data.get("owner_id")
    if owner_id is not None and not _is_positive_int(owner_id):
        _audit_grant(
            "denied",
            actor=identity["actor"],
            dataset_id=dataset_id,
            reason="invalid_owner_id",
        )
        return jsonify({"error": "owner_id must be a positive integer"}), 400

    try:
        dataset = _find_dataset(dataset_id)
        if dataset is None:
            _audit_grant(
                "denied",
                actor=identity["actor"],
                dataset_id=dataset_id,
                reason="dataset_not_found",
            )
            return jsonify({"error": "Dataset not found"}), 404

        role_name = consumer_role_name(dataset.table_name)
        role = security_manager.find_role(role_name)
        if role is None:
            # The role only came into existence when a consume user first logged
            # into Superset, so a pipeline that linked its dataset before anyone
            # had logged in was refused here and the product stayed unreadable
            # for everyone (SPEED-1033). Create it instead: a fresh role holds no
            # permission beyond the single dataset granted below, and membership
            # is assigned by the access-request path, not here.
            role = security_manager.add_role(role_name)
            if role is None:
                _audit_grant(
                    "denied",
                    actor=identity["actor"],
                    dataset_id=dataset_id,
                    reason="role_creation_failed",
                )
                return jsonify({"error": "Could not create the consumer role"}), 500
            # A role appearing out of nowhere should be visible in the trail.
            # Without this line it is indistinguishable from a grant onto a role
            # that already existed, and the role name derives from a dataset
            # name the caller influenced.
            _audit_grant(
                "role_created",
                actor=identity["actor"],
                dataset_id=dataset_id,
                reason=f"role={role_name}",
            )

        ensure_base_perms(role)
        perm_name = dataset.get_perm()
        perm_view = security_manager.add_permission_view_menu(
            "datasource_access",
            perm_name,
        )

        if perm_view not in role.permissions:
            role.permissions.append(perm_view)

        owner_added = False
        if owner_id is not None:
            owner = db.session.get(security_manager.user_model, owner_id)
            if owner is None:
                _audit_grant(
                    "owner_not_found",
                    actor=identity["actor"],
                    dataset_id=dataset_id,
                    reason=f"owner_id={owner_id}",
                )
            elif role not in owner.roles:
                owner.roles.append(role)
                owner_added = True

        db.session.commit()
        _audit_grant(
            "granted",
            actor=identity["actor"],
            dataset_id=dataset_id,
            reason="approved_provisioning_identity",
        )
        return (
            jsonify(
                {
                    "message": "Role permissions updated",
                    "role": role_name,
                    "dataset_id": dataset_id,
                    "added": {
                        "base": ["can_samples/Datasource"],
                        "dataset": f"datasource_access/{perm_name}",
                        "owner_role_membership": owner_added,
                    },
                }
            ),
            200,
        )

    except Exception:
        db.session.rollback()
        _audit_grant(
            "failed",
            actor=identity["actor"],
            dataset_id=dataset_id,
            reason="internal_error",
        )
        return jsonify({"error": "Unable to grant dataset access"}), 500


def _audit_cache_invalidation(outcome, actor="anonymous", dataset_id=None, reason=""):
    log = logger.info if outcome == "invalidated" else logger.warning
    log(
        "Dataset cache invalidation outcome=%s actor=%s dataset_id=%s reason=%s",
        outcome,
        actor,
        dataset_id,
        reason,
    )


# Authenticated by a bearer token only, never by a cookie, so CSRF does not
# apply; the worst a call can do is make one dataset's charts re-run.
@api_bp.route("/invalidate-dataset-cache", methods=["POST"])
@csrf.exempt
def invalidate_dataset_cache():
    """
    Make every cached query result of one dataset unreachable, after a data
    product run reloaded its table (SPEED-1725).

    Superset builds a chart's cache key from the dataset's changed_on, so
    moving it makes every key computed from then on differ from every key
    cached before, in one UPDATE. That covers results cached at any time, and
    a query that started before the reload and stores its old rows afterwards
    stores them under the old key, which nothing reads again. The old entries
    stay in Redis until they expire. Superset's own /api/v1/cachekey/invalidate
    is no use here: it only knows keys recorded with
    STORE_CACHE_KEYS_IN_METADATA_DB, and deletes them from a cache that does
    not hold chart results. Body: {"dataset_id": <int>}.
    """
    identity, auth_error = _get_service_identity(
        os.getenv("AIRFLOW_KEYCLOAK_CLIENT_ID"), _audit_cache_invalidation
    )
    if auth_error:
        return auth_error

    data = request.get_json(silent=True)
    dataset_id = data.get("dataset_id") if isinstance(data, dict) else None
    if not isinstance(data, dict) or set(data) - {"dataset_id"} or not _is_positive_int(dataset_id):
        _audit_cache_invalidation(
            "denied", actor=identity["actor"], reason="invalid_payload"
        )
        return jsonify({"error": "dataset_id must be a positive integer"}), 400

    try:
        dataset = _find_dataset(dataset_id)
        if dataset is None:
            _audit_cache_invalidation(
                "denied",
                actor=identity["actor"],
                dataset_id=dataset_id,
                reason="dataset_not_found",
            )
            return jsonify({"error": "Dataset not found"}), 404

        dataset.changed_on = datetime.now()
        db.session.commit()
    except Exception:
        db.session.rollback()
        _audit_cache_invalidation(
            "failed",
            actor=identity["actor"],
            dataset_id=dataset_id,
            reason="internal_error",
        )
        return jsonify({"error": "Unable to invalidate the dataset cache"}), 500

    _audit_cache_invalidation(
        "invalidated", actor=identity["actor"], dataset_id=dataset_id
    )
    return jsonify({"dataset_id": dataset_id}), 200


MAX_INVALIDATED_USERNAMES = 500


def _audit_invalidation(outcome, actor="anonymous", reason=""):
    log = logger.info if outcome == "invalidated" else logger.warning
    log(
        "Consumer role invalidation outcome=%s actor=%s reason=%s",
        outcome,
        actor,
        reason,
    )


# Authenticated by a bearer token only, never by a cookie, so CSRF does not
# apply; the worst a call can do is make users' roles be re-checked.
@api_bp.route("/consumer-roles/invalidate", methods=["POST"])
@csrf.exempt
def invalidate_consumer_roles():
    """
    Ask Superset to re-sync data-product consumer roles from Keycloak on the
    affected users' next request, after the backend granted or revoked access.
    Body: {"usernames": [...]} or {"all": true}.
    """
    identity, auth_error = _get_service_identity(
        os.getenv("KEYCLOAK_CLIENT_ID"), _audit_invalidation
    )
    if auth_error:
        return auth_error

    data = request.get_json(silent=True)
    everyone = isinstance(data, dict) and data.get("all") is True
    usernames = data.get("usernames") if isinstance(data, dict) else None
    valid_usernames = (
        isinstance(usernames, list)
        and 0 < len(usernames) <= MAX_INVALIDATED_USERNAMES
        and all(isinstance(name, str) and name.strip() for name in usernames)
    )
    if not isinstance(data, dict) or set(data) - {"usernames", "all"} or everyone == valid_usernames:
        _audit_invalidation("denied", actor=identity["actor"], reason="invalid_payload")
        return (
            jsonify(
                {
                    "error": 'Send either {"all": true} or {"usernames": [...]} '
                    f"with 1 to {MAX_INVALIDATED_USERNAMES} names"
                }
            ),
            400,
        )

    try:
        if everyone:
            consumer_role_freshness.invalidate_all()
        else:
            consumer_role_freshness.invalidate(usernames)
    except redis.RedisError:
        _audit_invalidation("failed", actor=identity["actor"], reason="store_unavailable")
        return jsonify({"error": "Role freshness store unavailable"}), 503

    scope = "all" if everyone else f"usernames={len(usernames)}"
    _audit_invalidation("invalidated", actor=identity["actor"], reason=scope)
    return jsonify({"invalidated": "all" if everyone else len(usernames)}), 200
