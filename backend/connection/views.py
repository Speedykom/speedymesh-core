import copy
import logging
import re
from urllib.parse import urlsplit

from django.db import IntegrityError, transaction
from django.db.models import Q
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from utils.aead import AeadError
from utils.audit_logger import audit_logger
from utils.keycloak_auth import retrieve_current_user_id

from . import hop_workspace, services
from .connectors import ConnectorValidationError, all_connectors, get_connector
from .connectors.adhmat import normalized_base_url
from .models import Connection
from .permissions import IsConnectionRuntimeCaller

logger = logging.getLogger(__name__)

# The name becomes a Hop metadata file name in a user's workspace, so no path
# separators; letters of any script are fine.
NAME_PATTERN = re.compile(r"^[\w][\w .()\-]{0,119}$", re.UNICODE)

TAGS = ["Connections"]


def _error(message, http_status, **extra):
    return Response({"status": "error", "message": message, **extra}, status=http_status)


def _current_user(request):
    user_id = retrieve_current_user_id(request)
    if not user_id:
        return None
    return str(user_id)


def _resolve_scope(data, user_teams):
    """(scope, team_id, team_name) from a request, or raise ValueError."""
    scope = data.get("scope") or Connection.SCOPE_USER
    if scope == Connection.SCOPE_USER:
        return scope, "", ""
    if scope != Connection.SCOPE_TEAM:
        raise ValueError("Choose who can use the data source: only you or one of your teams.")
    team_id = str(data.get("teamId") or "").strip()
    if team_id not in user_teams:
        raise ValueError("You can only share a data source with a team you belong to.")
    return scope, team_id, user_teams[team_id]


def _name_taken(connection):
    """Whether another data source in the same place has this name, in any case."""
    same_place = (
        Q(scope=Connection.SCOPE_TEAM, team_id=connection.team_id)
        if connection.scope == Connection.SCOPE_TEAM
        else Q(scope=Connection.SCOPE_USER, owner_id=connection.owner_id)
    )
    return Connection.objects.filter(same_place, name__iexact=connection.name).exclude(pk=connection.pk).exists()


def _place_and_name(connection):
    return connection.name, connection.scope, connection.team_id, connection.owner_id


def _check_name(name):
    if not isinstance(name, str) or not NAME_PATTERN.match(name.strip()):
        raise ValueError("Use letters, numbers, spaces and . _ - ( ) in the name, up to 120 characters.")
    return name.strip()


def _validation_response(error):
    return _error("Some settings need fixing.", status.HTTP_400_BAD_REQUEST, fields=error.errors)


def _sync_workspace(user_id):
    # Best effort: the change is saved either way, and every workspace picks
    # it up when it next starts. Teammates' running workspaces update then too.
    try:
        hop_workspace.sync_user_workspace(user_id)
    except Exception:
        logger.warning("Could not refresh saved connections in the user's Hop workspace", exc_info=True)


def _refuse_address_change(user_id, connection, base_url, permission_checked=False):
    """A response refusing the new address, or None when it may be saved."""
    from pipeline.connection_address import ADDRESS_PARAMETERS, check_address
    from pipeline.models import Pipeline

    if connection.connector_type not in ADDRESS_PARAMETERS:
        return None
    if not permission_checked and not services.may_change_address(user_id, connection):
        return _error(
            "Only the person who created this data source or the team's administrator can change its "
            "address, because every pipeline built on it moves too.",
            status.HTTP_403_FORBIDDEN,
        )
    if Pipeline.objects.filter(connection_id=connection.id).exists():
        try:
            check_address(connection.connector_type, base_url)
        except ValueError as unusable:
            return _error(str(unusable), status.HTTP_400_BAD_REQUEST, fields={"base_url": str(unusable)})
    return None


def _repoint_pipelines(user_id, connection, old_base_url, base_url):
    # pipeline imports this app, so it is imported here, not at the top.
    from pipeline.connection_address import repoint_pipelines

    moved, failed, repoint_failed = [], [], False
    try:
        moved, failed = repoint_pipelines(connection, base_url)
    except Exception:
        logger.exception("Could not move the pipelines of connection %s to its new address", connection.id)
        repoint_failed = True
    # The address changed either way, so it is always recorded, also when no
    # pipeline used it or moving them failed.
    metadata = {
        "connection": connection.name,
        "from_host": urlsplit(old_base_url or "").netloc,
        "to_host": urlsplit(base_url).netloc,
        "pipelines_moved": moved,
        "pipelines_failed": failed,
    }
    if repoint_failed:
        metadata["repoint_failed"] = True
    audit_logger.log_event(
        event_type="CONNECTION_ADDRESS_CHANGED",
        resource_type="connection",
        resource_id=connection.id,
        user_id=user_id,
        metadata=metadata,
    )


class ConnectionTypesView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "pipeline:read"}

    @swagger_auto_schema(operation_summary="List the source types a connection can have", tags=TAGS)
    def get(self, request):
        return Response({"types": [connector.schema() for connector in all_connectors()]})


class ConnectionListView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "pipeline:read", "POST": "pipeline:add"}

    @swagger_auto_schema(operation_summary="List the connections you can use", tags=TAGS)
    def get(self, request):
        user_id = _current_user(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        teams = services.teams_of(user_id)
        connections = list(services.visible_to(user_id, teams))
        usage = services.usage_counts([c.id for c in connections])
        return Response(
            {
                "connections": [services.serialize(c, usage.get(str(c.id), 0)) for c in connections],
                "teams": [{"id": team_id, "name": name} for team_id, name in teams.items()],
            }
        )

    @swagger_auto_schema(
        operation_summary="Save a new connection",
        tags=TAGS,
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            required=["name", "type", "values"],
            properties={
                "name": openapi.Schema(type=openapi.TYPE_STRING),
                "description": openapi.Schema(type=openapi.TYPE_STRING),
                "type": openapi.Schema(type=openapi.TYPE_STRING, description="dhis2 or fhir"),
                "scope": openapi.Schema(type=openapi.TYPE_STRING, description="user or team"),
                "teamId": openapi.Schema(type=openapi.TYPE_STRING),
                "values": openapi.Schema(type=openapi.TYPE_OBJECT),
            },
        ),
    )
    def post(self, request):
        user_id = _current_user(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        connector = get_connector(request.data.get("type"))
        if connector is None:
            return _error("Unknown data source type.", status.HTTP_400_BAD_REQUEST)
        try:
            name = _check_name(request.data.get("name"))
            scope, team_id, team_name = _resolve_scope(request.data, services.teams_of(user_id))
            config, secrets = connector.normalize(request.data.get("values"))
        except ConnectorValidationError as invalid:
            return _validation_response(invalid)
        except ValueError as invalid:
            return _error(str(invalid), status.HTTP_400_BAD_REQUEST)

        connection = Connection(
            name=name,
            description=(request.data.get("description") or "").strip(),
            connector_type=connector.type,
            config=config,
            scope=scope,
            owner_id=user_id,
            team_id=team_id,
            team_name=team_name,
            created_by=user_id,
            updated_by=user_id,
        )
        if _name_taken(connection):
            return _error("A data source with this name already exists there.", status.HTTP_409_CONFLICT)
        try:
            services.write_secrets(connection, secrets)
            with transaction.atomic():
                connection.save()
        except AeadError:
            logger.exception("Could not encrypt connection secrets")
            return _error("Could not protect the data source's secrets.", status.HTTP_500_INTERNAL_SERVER_ERROR)
        except IntegrityError:
            return _error("A data source with this name already exists there.", status.HTTP_409_CONFLICT)

        if request.data.get("test", True):
            services.record_test(connection, connector.test({**config, **secrets}))
        _sync_workspace(user_id)
        return Response(services.serialize(connection), status=status.HTTP_201_CREATED)


class ConnectionDetailView(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"GET": "pipeline:read", "PUT": "pipeline:update", "DELETE": "pipeline:delete"}

    def _load(self, request, connection_id):
        user_id = _current_user(request)
        if not user_id:
            return None, None, _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        teams = services.teams_of(user_id)
        connection = services.get_visible(user_id, connection_id, teams)
        if connection is None:
            return None, None, _error("Data source not found.", status.HTTP_404_NOT_FOUND)
        return user_id, (connection, teams), None

    @swagger_auto_schema(operation_summary="Get one connection", tags=TAGS)
    def get(self, request, connection_id):
        _, loaded, failure = self._load(request, connection_id)
        if failure:
            return failure
        connection, _ = loaded
        usage = services.usage_counts([connection.id])
        return Response(services.serialize(connection, usage.get(str(connection.id), 0)))

    @swagger_auto_schema(
        operation_summary="Change a connection. Secret fields left empty keep their saved value.", tags=TAGS
    )
    def put(self, request, connection_id):
        user_id, loaded, failure = self._load(request, connection_id)
        if failure:
            return failure
        connection, teams = loaded
        connector = get_connector(connection.connector_type)
        if connector is None:
            return _error("This data source type is no longer supported.", status.HTTP_400_BAD_REQUEST)
        # Who may move the address or the team is decided on the connection as it
        # was loaded: a scope change in the same request must not choose the team
        # whose administrator is asked.
        as_loaded = copy.copy(connection)

        try:
            if "name" in request.data:
                connection.name = _check_name(request.data.get("name"))
            if "scope" in request.data:
                scope, team_id, team_name = _resolve_scope(request.data, teams)
                if connection.scope == Connection.SCOPE_TEAM and scope == Connection.SCOPE_USER:
                    raise ValueError("A team data source cannot be made personal. Create a personal copy instead.")
                moves_team = connection.scope == Connection.SCOPE_TEAM and team_id != connection.team_id
                if moves_team and not services.may_change_address(user_id, as_loaded):
                    return _error(
                        "Only the person who created this data source or the team's administrator can move it to "
                        "another team, because the team's pipelines use it.",
                        status.HTTP_403_FORBIDDEN,
                    )
                connection.scope, connection.team_id, connection.team_name = scope, team_id, team_name
            submitted = dict(request.data.get("values") or {})
            saved = services.values_of(connection)
            old_base_url = saved.get("base_url")
            submitted_base_url = submitted.get("base_url")
            adhmat_address_changed = (
                connector.type == "adhmat"
                and submitted_base_url is not None
                and normalized_base_url(submitted_base_url) != normalized_base_url(old_base_url)
            )
            for key in connector.secret_keys():
                if connector.type == "adhmat" and key == "share_credential" and adhmat_address_changed:
                    continue
                if not submitted.get(key):
                    submitted[key] = saved.get(key)
            merged = {**connection.config, **submitted} if "values" not in request.data else submitted
            config, secrets = connector.normalize(merged)
        except ConnectorValidationError as invalid:
            return _validation_response(invalid)
        except ValueError as invalid:
            return _error(str(invalid), status.HTTP_400_BAD_REQUEST)
        except AeadError:
            logger.exception("Could not read saved connection secrets")
            return _error("Could not read the data source's saved secrets.", status.HTTP_500_INTERNAL_SERVER_ERROR)

        new_base_url = config.get("base_url")
        if connector.type == "adhmat":
            # The template compares the address without trailing slashes, so
            # adding one does not move anything.
            address_changed = bool(new_base_url) and normalized_base_url(new_base_url) != normalized_base_url(
                old_base_url
            )
        else:
            address_changed = bool(new_base_url) and new_base_url != old_base_url
        adhmat_authority_changed = connector.type == "adhmat" and any(
            {**config, **secrets}.get(key) != saved.get(key)
            for key in ("share_credential", "publisher_id", "tenant_code")
        )
        if adhmat_authority_changed and not services.may_change_address(user_id, as_loaded):
            return _error(
                "Only the person who created this data source or the team's administrator can change its share "
                "credential or expected publisher and tenant, because every pipeline built on it trusts them.",
                status.HTTP_403_FORBIDDEN,
            )
        if address_changed:
            refusal = _refuse_address_change(
                user_id, as_loaded, new_base_url, permission_checked=adhmat_authority_changed
            )
            if refusal is not None:
                return refusal

        if "description" in request.data:
            connection.description = (request.data.get("description") or "").strip()
        connection.config = config
        connection.updated_by = user_id
        # Only a new name or a new place is checked, so legacy names that differ
        # only by case (Hmis and HMIS) can still be edited.
        renamed_or_moved = _place_and_name(connection) != _place_and_name(as_loaded)
        if renamed_or_moved and _name_taken(connection):
            return _error("A data source with this name already exists there.", status.HTTP_409_CONFLICT)
        try:
            services.write_secrets(connection, secrets)
            with transaction.atomic():
                connection.save()
        except AeadError:
            logger.exception("Could not encrypt connection secrets")
            return _error("Could not protect the data source's secrets.", status.HTTP_500_INTERNAL_SERVER_ERROR)
        except IntegrityError:
            return _error("A data source with this name already exists there.", status.HTTP_409_CONFLICT)

        if request.data.get("test", True):
            services.record_test(connection, connector.test({**config, **secrets}))
        _sync_workspace(user_id)
        if address_changed:
            _repoint_pipelines(user_id, connection, old_base_url, new_base_url)
        usage = services.usage_counts([connection.id])
        return Response(services.serialize(connection, usage.get(str(connection.id), 0)))

    @swagger_auto_schema(operation_summary="Delete a connection no pipeline uses", tags=TAGS)
    def delete(self, request, connection_id):
        from pipeline.models import Pipeline

        user_id, loaded, failure = self._load(request, connection_id)
        if failure:
            return failure
        connection, _ = loaded
        users = list(Pipeline.objects.filter(connection_id=connection.id).values_list("name", flat=True)[:50])
        if users:
            return _error(
                "Pipelines still use this data source. Move them to another data source first.",
                status.HTTP_409_CONFLICT,
                pipelines=users,
            )
        connection.delete()
        _sync_workspace(user_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ConnectionTestView(APIView):
    """Test a saved connection, optionally with edits that are not saved yet."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"POST": "pipeline:read"}

    @swagger_auto_schema(operation_summary="Test a saved connection", tags=TAGS)
    def post(self, request, connection_id):
        user_id = _current_user(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        connection = services.get_visible(user_id, connection_id)
        if connection is None:
            return _error("Data source not found.", status.HTTP_404_NOT_FOUND)
        connector = get_connector(connection.connector_type)
        try:
            saved = services.values_of(connection)
            submitted = dict(request.data.get("values") or {})
            if submitted:
                submitted_base_url = submitted.get("base_url")
                adhmat_address_changed = (
                    connector.type == "adhmat"
                    and submitted_base_url is not None
                    and normalized_base_url(submitted_base_url) != normalized_base_url(saved.get("base_url"))
                )
                for key in connector.secret_keys():
                    if connector.type == "adhmat" and key == "share_credential" and adhmat_address_changed:
                        continue
                    if not submitted.get(key):
                        submitted[key] = saved.get(key)
                config, secrets = connector.normalize(submitted)
                values = {**config, **secrets}
            else:
                values = saved
        except ConnectorValidationError as invalid:
            return _validation_response(invalid)
        except AeadError:
            return _error("Could not read the data source's saved secrets.", status.HTTP_500_INTERNAL_SERVER_ERROR)

        result = connector.test(values)
        if not submitted:
            services.record_test(connection, result)
        return Response({"ok": result.ok, "message": result.message, "details": result.details})


class ConnectionSampleView(APIView):
    """Read one answer or file through a saved connection and describe it (REST API and web CSV wizards)."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"POST": "pipeline:read"}

    @swagger_auto_schema(operation_summary="Preview what a saved connection answers", tags=TAGS)
    def post(self, request, connection_id):
        user_id = _current_user(request)
        if not user_id:
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        connection = services.get_visible(user_id, connection_id)
        if connection is None:
            return _error("Data source not found.", status.HTTP_404_NOT_FOUND)
        connector = get_connector(connection.connector_type)
        if not hasattr(connector, "sample"):
            return _error("This data source type has no preview.", status.HTTP_400_BAD_REQUEST)
        try:
            values = services.values_of(connection)
        except AeadError:
            return _error("Could not read the data source's saved secrets.", status.HTTP_500_INTERNAL_SERVER_ERROR)
        if connection.connector_type == "web_file":
            result = connector.sample(values, str(request.data.get("delimiter") or "auto"))
        else:
            result = connector.sample(
                values,
                str(request.data.get("path") or ""),
                str(request.data.get("query") or ""),
                str(request.data.get("rowsPath") or "") or None,
            )
        return Response({"ok": result.ok, "message": result.message, "details": result.details})


class ConnectionDraftTestView(APIView):
    """Test settings before they are saved (the Test button in the Add form)."""

    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin]
    keycloak_scopes = {"POST": "pipeline:read"}

    @swagger_auto_schema(operation_summary="Test connection settings without saving them", tags=TAGS)
    def post(self, request):
        if not _current_user(request):
            return _error("Could not determine current user", status.HTTP_401_UNAUTHORIZED)
        connector = get_connector(request.data.get("type"))
        if connector is None:
            return _error("Unknown data source type.", status.HTTP_400_BAD_REQUEST)
        try:
            config, secrets = connector.normalize(request.data.get("values"))
        except ConnectorValidationError as invalid:
            return _validation_response(invalid)
        result = connector.test({**config, **secrets})
        return Response({"ok": result.ok, "message": result.message, "details": result.details})


class ConnectionRuntimeView(APIView):
    """Airflow asks here for what a scheduled pipeline run needs.

    Keycloak-exempt; the caller must present ``CONNECTION_RUNTIME_TOKEN``.
    Access is checked for the pipeline's owner, not for the caller, so a run
    only ever receives connections its owner can use today.
    """

    permission_classes = [IsConnectionRuntimeCaller]

    @swagger_auto_schema(auto_schema=None)
    def post(self, request):
        user_id = str(request.data.get("userId") or "").strip()
        connection_ids = request.data.get("connectionIds") or []
        if not user_id or not isinstance(connection_ids, list):
            return _error("userId and connectionIds are required.", status.HTTP_400_BAD_REQUEST)
        try:
            bundle = services.runtime_bundle(user_id, [str(c) for c in connection_ids])
        except AeadError:
            logger.exception("Could not decrypt connection secrets for a pipeline run")
            return _error("Could not read connection secrets.", status.HTTP_500_INTERNAL_SERVER_ERROR)
        return Response(bundle)
