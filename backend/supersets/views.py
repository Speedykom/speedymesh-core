import json
import logging
import os
import re
from http.cookies import SimpleCookie

import requests
from django.conf import settings
from django.http import StreamingHttpResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from keycloak import KeycloakError
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.keycloak_impersonation import ImpersonationSubjectMismatch, get_auth_token, release_auth_token
from core.permissions import IsKeycloakAuthenticated, IsNotOrganizationAdmin
from data_product.models import DataProduct
from utils.decorators import DenySuperAdmin, team_org_membership_required
from utils.keycloak_auth import DataProductScope, get_user_dp_permissions

from .agent_client import parse_id

logger = logging.getLogger(__name__)

log = logging.getLogger("SupersetAPI")


# A row level rule that matches nothing. Superset ANDs a guest token's rules
# into the query for the dataset they name, so an always false clause returns no
# rows for that one dataset and leaves the rest of the dashboard alone.
DENY_EVERY_ROW = "1 = 0"

# The connection the pipeline registers its datasets on, named as the DataLens
# publisher and the compose files name it.
DEFAULT_PLATFORM_CONNECTION = "SpeedyMesh ClickHouse"
# The schema the pipeline's link step creates every product dataset in (airflow superset_client.create_dataset).
PLATFORM_DATASET_SCHEMA = "default"

# A search fragment typed into a chart/dashboard list is short human text, never
# a document. Cap it so a runaway path segment can never bloat the Superset
# request, and reject anything longer before Superset is asked (SPEED-1576).
MAX_SUPERSET_SEARCH_LENGTH = 200


def _superset_list_filter(column, text, **extra):
    """Build the ``q`` parameter of a Superset list request.

    The old code stitched the caller's text straight into the JSON string, so a
    quote, brace or backslash retargeted the filter (or broke the request).
    Build one Python object and serialise it with json.dumps instead, so the
    text always lands as a single literal filter value. Extra keys (columns,
    page_size, ...) are folded into the same object.
    """
    payload = {"filters": [{"col": column, "opr": "ct", "value": text}], **extra}
    return json.dumps(payload, separators=(",", ":"))


def _platform_connection():
    name = os.getenv("SUPERSET_SPEEDYMESH_DB_NAME") or DEFAULT_PLATFORM_CONNECTION
    return name.strip().strip('"').strip()


def _product_of_dataset(dataset, table_name):
    """The data product a dataset was made for, or None when that cannot be shown.

    The pipeline's link step creates one kind of dataset for a product: a
    physical table on the platform's ClickHouse connection, named after the
    product, in the schema the pipeline uses. The name alone proves none of that. A dataset built from custom SQL
    carries the name its author chose and reads whatever the SQL says, so it can
    be named after a product the viewer may consume while reading one they may
    not, and a dataset on another connection, or in another schema of the same one, reads
    another table that merely shares the name. Only a dataset with the pipeline's shape is tied to a
    product by its name; any other, and any answer that does not say, has none
    (SPEED-1494).
    """
    # The dashboard's datasets listing always carries the key (Superset's
    # DashboardDatasetSchema), None for a physical dataset, and Superset calls a
    # dataset virtual when it has any SQL. The same schema carries "schema", so a
    # missing or different one is not the pipeline's dataset.
    if "sql" not in dataset or dataset["sql"] not in (None, ""):
        return None
    database = dataset.get("database")
    if not isinstance(database, dict):
        return None
    connection = _platform_connection()
    if not connection or database.get("name") != connection:
        return None
    if dataset.get("schema") != PLATFORM_DATASET_SCHEMA:
        return None
    return DataProduct.objects.filter(name=table_name).first()


def _guest_rls_rules(request, dashboard_id, headers):
    """Blank the datasets on this dashboard that the caller may not consume.

    A guest token names a shared account and Superset gives every guest the one
    globally configured role, so the role itself cannot carry per viewer access.
    What a token can carry is row level rules. This turns "which products may
    you consume" into one always false rule per dataset you may not, which is
    what lets a dashboard built on several products show a viewer their part of
    it and nothing else (SPEED-1053).

    Fails closed. An unreachable Superset or a dataset without an id refuses the
    token rather than mint one that reads more than it should, and a dataset
    that cannot be tied to a data product is blanked, not trusted. It is tied by
    how it was made, not by its name alone (``_product_of_dataset``).

    Returns (rules, restricted, None), or (None, None, response) when the token
    must be refused. ``restricted`` names the data products behind the blanked
    datasets, so the portal can tell the viewer why those charts are empty
    instead of leaving "No data" to read like a fault. A dataset that cannot be
    tied to a data product is listed by its own name with no id.
    """
    refusal = Response(
        {"errorMessage": "Dashboard not available"},
        status=status.HTTP_403_FORBIDDEN,
    )

    url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{dashboard_id}/datasets"
    try:
        answer = requests.get(url, headers=headers, timeout=30)
    except requests.RequestException:
        log.exception("Cannot list the datasets of dashboard %s; denying", dashboard_id)
        return None, None, refusal

    if not answer.ok:
        log.warning(
            "Refusing a guest token for dashboard %s: listing its datasets answered %s",
            dashboard_id,
            answer.status_code,
        )
        return None, None, refusal

    try:
        body = answer.json()
    except ValueError:
        log.warning("The datasets of dashboard %s are not JSON; denying", dashboard_id)
        return None, None, refusal

    # A shape this code does not recognise is not an empty dashboard, it is an
    # answer it cannot reason about, so it denies rather than minting a token
    # with no rules at all. An absent or null result is that case too: it says
    # nothing about which datasets the dashboard carries, and reading it as
    # "none" issued an unrestricted token (SPEED-1059).
    if not isinstance(body, dict):
        log.warning("The datasets of dashboard %s are not an object; denying", dashboard_id)
        return None, None, refusal
    datasets = body.get("result")
    if not isinstance(datasets, list):
        log.warning("The datasets of dashboard %s are not a list; denying", dashboard_id)
        return None, None, refusal

    rules = []
    restricted = []
    for dataset in datasets:
        if not isinstance(dataset, dict):
            log.warning("Dashboard %s lists a dataset that is not an object; denying", dashboard_id)
            return None, None, refusal
        dataset_id = dataset.get("id")
        table_name = dataset.get("table_name")
        table_name = table_name.strip() if isinstance(table_name, str) else ""
        if isinstance(dataset_id, bool) or not isinstance(dataset_id, int) or not table_name:
            # Without an id there is no rule that could blank it, so the whole
            # token goes rather than leaving one dataset readable.
            log.warning("Dashboard %s carries a dataset this code cannot scope; denying", dashboard_id)
            return None, None, refusal

        product = _product_of_dataset(dataset, table_name)
        if product is None:
            log.info(
                "Dashboard %s: dataset %s (%s) is tied to no data product; blanking it",
                dashboard_id,
                dataset_id,
                table_name,
            )
        permitted = bool(product) and bool(
            get_user_dp_permissions(
                request,
                str(product.id),
                [DataProductScope.CONSUME, DataProductScope.OWN],
            )
        )
        if not permitted:
            rules.append({"dataset": dataset_id, "clause": DENY_EVERY_ROW})
            entry = {"id": str(product.id), "name": product.name} if product else {"id": None, "name": table_name}
            if entry not in restricted:
                restricted.append(entry)

    return rules, restricted, None


MAX_FAVOURITE_IDS = 100


def _favourite_ids(text: str) -> list[int] | None:
    """The ids of a ``[1,2,3]`` favourite-status query, or None when it is anything else (SPEED-1993)."""
    if len(text) > 1000:
        return None
    try:
        parsed = json.loads(text)
    except ValueError:
        return None
    if not isinstance(parsed, list) or not parsed or len(parsed) > MAX_FAVOURITE_IDS:
        return None
    ids = [parse_id(item) for item in parsed]
    return None if any(i is None for i in ids) else ids


class CallerNotIdentified(APIException):
    # Not DRF's NotAuthenticated: these views have no authentication classes, so DRF would turn that into a 403.
    status_code = status.HTTP_401_UNAUTHORIZED
    default_detail = "Not authenticated."
    default_code = "not_authenticated"


class SupersetUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "Superset cannot be reached right now."
    default_code = "superset_unavailable"


class SupersetAPI(APIView):
    permission_classes = [IsKeycloakAuthenticated, IsNotOrganizationAdmin, DenySuperAdmin]

    def caller_token(self):
        """A Superset token for exactly the signed-in caller, ended when the request is done."""
        userinfo = getattr(self.request, "userinfo", None) or {}
        username, user_id = userinfo.get("preferred_username"), userinfo.get("sub")
        if not userinfo:
            # Paths exempt from KeycloakMiddleware (the CSRF token) have no userinfo; CurrentUserMiddleware
            # still identifies the caller from the signature-checked bearer token.
            current_user = getattr(self.request, "current_user", None) or {}
            username, user_id = current_user.get("username"), current_user.get("id")
        if not username or not user_id:
            raise CallerNotIdentified()
        try:
            tokens = get_auth_token(username, expected_sub=user_id)
        except ImpersonationSubjectMismatch:
            raise PermissionDenied("Superset did not confirm this account.") from None
        except KeycloakError:
            log.warning("The Superset token exchange failed", exc_info=True)
            raise SupersetUnavailable() from None
        self._superset_tokens = [*getattr(self, "_superset_tokens", []), tokens]
        return tokens

    def authorize(self, headers):
        headers["Authorization"] = f"Bearer {self.caller_token()['access_token']}"
        log.debug("Added authorization header to Superset request")
        return headers

    def dispatch(self, request, *args, **kwargs):
        try:
            return super().dispatch(request, *args, **kwargs)
        finally:
            # Also when the view fails in a way DRF does not turn into a response.
            for tokens in getattr(self, "_superset_tokens", []):
                release_auth_token(tokens)
            self._superset_tokens = []

    def csrf_session(self):
        """Return (token, cookies) to satisfy Superset's CSRF on write calls.

        Superset runs with WTF_CSRF_ENABLED=True, so its write endpoints
        (e.g. POST /dashboard/{id}/embedded) need both the CSRF token (sent as
        X-CSRFToken) and the CSRF *session* cookie Superset set when it issued
        that token — otherwise it answers "The CSRF (session) token is missing".

        Superset marks that cookie Secure and Domain=<external host>, so over the
        internal http://superset:8088 connection `requests` silently drops it.
        We therefore read the session value straight off the Set-Cookie header
        and hand it back so the caller can forward it explicitly on the write.

        Returns (token, cookies); token is None / cookies empty on any failure,
        and the caller still attempts the write so Superset's error surfaces.
        """
        token, cookies = None, {}
        try:
            response = requests.get(
                f"{os.getenv('SUPERSET_BASE_URL')}/security/csrf_token/",
                headers=self.authorize({}),
                timeout=30,
            )
            if response.status_code >= 400:
                log.warning("Superset CSRF token request failed with code %d", response.status_code)
                return token, cookies
            token = response.json().get("result")
            session_cookie = response.cookies.get("session")
            if not session_cookie:
                # The cookie is Domain-scoped to the external host, so it may not
                # land in response.cookies; parse it off the raw header instead.
                jar = SimpleCookie()
                jar.load(response.headers.get("Set-Cookie", ""))
                if "session" in jar:
                    session_cookie = jar["session"].value
            if session_cookie:
                cookies = {"session": session_cookie}
        except APIException:
            # A refused or failed exchange is the caller's answer, not a missing CSRF token.
            raise
        except Exception:
            log.exception("Could not fetch a Superset CSRF token")
        return token, cookies


class ListDashboardsAPI(SupersetAPI):
    """
    API view to superset dashboards
    """

    keycloak_scopes = {
        "GET": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="List Superset dashboards",
        operation_description="Returns all Superset dashboards. Supports optional `query` path param to filter by title.",
        tags=["Superset"],
        responses={200: openapi.Response(description="List of dashboards")},
    )
    @team_org_membership_required
    def get(self, request, query=None):
        """
        Endpoint for listing superset dashboards
        """
        log.debug("Listing Superset dashboards with query %s", query)
        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/"
        headers = self.authorize(
            {
                "Content-Type": "application/json",
            }
        )
        if query:
            if len(query) > MAX_SUPERSET_SEARCH_LENGTH:
                return Response(
                    {"errorMessage": "Search text is too long"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            params = {"q": _superset_list_filter("dashboard_title", query)}
            superset_response = requests.get(
                url=url, headers=headers, params=params, timeout=settings.OUTBOUND_HTTP_TIMEOUT
            )
        else:
            params = {}
            superset_response = requests.get(
                url=url, headers=headers, params=params, timeout=settings.OUTBOUND_HTTP_TIMEOUT
            )

        if superset_response.status_code != 200:
            log.error(
                "Listing of Superset dashboards failed with code %d: %s",
                superset_response.status_code,
                superset_response.text,
            )
            return Response(
                {"errorMessage": superset_response.text},
                status=superset_response.status_code,
            )

        result = superset_response.json()
        log.debug("Successfully listed %d dashboards from Superset", result["count"])
        return Response(result, status=status.HTTP_200_OK)


class ListChartsAPI(SupersetAPI):
    """
    API view to superset charts
    """

    keycloak_scopes = {
        "GET": "chart:read",
    }

    @swagger_auto_schema(
        operation_summary="List Superset charts",
        operation_description="Returns all Superset charts. Supports optional `query` path param to filter by slice name.",
        tags=["Superset"],
        responses={200: openapi.Response(description="List of charts")},
    )
    @team_org_membership_required
    def get(self, request, query=None):
        """
        Endpoint for listing superset charts
        """
        url = f"{os.getenv('SUPERSET_BASE_URL')}/chart/"
        headers = self.authorize(
            {
                "Content-Type": "application/json",
            }
        )

        if query:
            if len(query) > MAX_SUPERSET_SEARCH_LENGTH:
                return Response(
                    {"errorMessage": "Search text is too long"},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            params = {
                "q": _superset_list_filter(
                    "slice_name",
                    query,
                    columns=[
                        "slice_url",
                        "slice_name",
                        "viz_type",
                        "datasource_name_text",
                        "created_by",
                        "created_on_delta_humanized",
                        "changed_by",
                    ],
                    page_size=1000000,
                )
            }
            response = requests.get(url=url, headers=headers, params=params, timeout=settings.OUTBOUND_HTTP_TIMEOUT)
        else:
            response = requests.get(url=url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)

        if response.status_code != 200:
            return Response({"errorMessage": response.json()}, status=response.status_code)

        return Response(response.json(), status=status.HTTP_200_OK)


class EnableEmbed(SupersetAPI):
    """
    API view to enable superset dashboard embed
    """

    keycloak_scopes = {
        "POST": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Enable Superset dashboard embed",
        operation_description="Enables embedding for a Superset dashboard by UID. Sets the allowed domains from the environment config.",
        tags=["Superset"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={"uid": openapi.Schema(type=openapi.TYPE_STRING, description="Dashboard UID")},
        ),
        responses={200: openapi.Response(description="Embed config")},
    )
    @team_org_membership_required
    def post(self, request):
        """
        Endpoint for enabling superset dashboard embed
        """
        uid = request.data.get("uid", None)
        # `/dashboard/None` is not a dashboard, and it must not be asked for.
        if not isinstance(uid, str) or not uid.strip():
            return Response(
                {"errorMessage": "A dashboard uid is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        uid = uid.strip()

        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{uid}/embedded"

        headers = self.authorize(
            {
                "Content-Type": "application/json",
            }
        )

        allowed_domains = [d.strip() for d in (os.getenv("SUPERSET_ALLOWED_DOMAINS") or "").split(",") if d.strip()]
        if not allowed_domains:
            # Superset reads an empty `allowed_domains` list as "allow every
            # referrer" — a missing/blank env var must not silently widen the
            # embed policy to unrestricted. Reject instead of persisting [].
            log.error("SUPERSET_ALLOWED_DOMAINS is unset or blank; refusing to enable embedding")
            return Response(
                {"errorMessage": "Embedding is not configured: SUPERSET_ALLOWED_DOMAINS must be set"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        csrf_token, csrf_cookies = self.csrf_session()
        if csrf_token:
            headers["X-CSRFToken"] = csrf_token
            headers["X-CSRF-TOKEN"] = csrf_token

        try:
            response = requests.post(
                url,
                json={"allowed_domains": allowed_domains},
                headers=headers,
                cookies=csrf_cookies,
                timeout=30,
            )
        except requests.RequestException:
            log.exception("Enabling embed for dashboard %s failed: Superset unreachable", uid)
            return Response(
                {"errorMessage": "Superset is unavailable"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if response.status_code != 200:
            log.error(
                "Enabling embed for dashboard %s failed with code %d: %s",
                uid,
                response.status_code,
                response.text,
            )
            return Response({"errorMessage": response.json()}, status=response.status_code)

        return Response(response.json(), status=status.HTTP_200_OK)  # result.uuid


class GetEmbeddable(SupersetAPI):
    """
    API view to get embedable superset dashboard
    """

    keycloak_scopes = {
        "GET": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Get embeddable Superset dashboard",
        operation_description="Returns the embed configuration for a specific Superset dashboard by ID.",
        tags=["Superset"],
        responses={200: openapi.Response(description="Embed config")},
    )
    @team_org_membership_required
    def get(self, request, *args, **kwargs):
        """
        Endpoint for listing embedable superset dashboard
        """
        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{kwargs['id']}/embedded"

        headers = self.authorize({})

        response = requests.get(url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)

        return Response(response.json(), status=response.status_code)  # result.uuid


class GetDashboardChartCount(SupersetAPI):
    """
    API view to check whether a dashboard has any charts, before the portal
    attempts to embed it.
    """

    keycloak_scopes = {
        "GET": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Get a Superset dashboard's chart count",
        operation_description="Returns how many charts a dashboard has, so the caller can decide whether to embed it.",
        tags=["Superset"],
        responses={200: openapi.Response(description="Chart count")},
    )
    @team_org_membership_required
    def get(self, request, *args, **kwargs):
        """
        Endpoint for checking a dashboard's chart count
        """
        dashboard_id = kwargs["id"]
        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{dashboard_id}"
        headers = self.authorize({})

        try:
            response = requests.get(url, headers=headers, timeout=30)
        except requests.RequestException:
            log.exception("Chart count check for dashboard %s failed: Superset unreachable", dashboard_id)
            return Response({"errorMessage": "Superset is unavailable"}, status=status.HTTP_502_BAD_GATEWAY)

        if not response.ok:
            return Response({"errorMessage": "Dashboard not found or inaccessible"}, status=response.status_code)

        chart_count = len(response.json().get("result", {}).get("charts", []))
        return Response({"chart_count": chart_count}, status=status.HTTP_200_OK)


class GetThumbnail(SupersetAPI):
    keycloak_scopes = {
        "GET": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Get dashboard thumbnail",
        operation_description="Returns the thumbnail image for a Superset dashboard. Triggers generation if none exists.",
        tags=["Superset"],
        responses={
            200: openapi.Response(description="Thumbnail image (streaming)"),
            202: "Thumbnail generation in progress",
            204: "Dashboard has no charts",
            500: "Internal server error",
        },
    )
    @team_org_membership_required
    def get(self, request, *args, **kwargs):
        """
        Endpoint for getting dashboard thumbnail
        """
        superset_base_url = os.getenv("SUPERSET_BASE_URL")
        dashboard_id = kwargs["id"]
        dashboard_meta_url = f"{superset_base_url}/dashboard/{dashboard_id}"
        headers = self.authorize({})

        try:
            meta_data_response = requests.get(
                dashboard_meta_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT
            )
            if not meta_data_response.ok:
                logger.error("Failed to fetch dashboard metadata (status code %d)", meta_data_response.status_code)
                return Response(
                    {"errorMessage": "Dashboard not found or inaccessible"}, status=meta_data_response.status_code
                )

            dashboard_data = meta_data_response.json()["result"]
            thumbnail_url = dashboard_data.get("thumbnail_url")
            chart_count = len(dashboard_data.get("charts", []))

            # Handle empty dashboards by returning 204
            if chart_count == 0:
                logger.info(f"Dashboard {dashboard_id} has no charts - returning 204")
                return Response(status=204)

            if not thumbnail_url:
                logger.info(f"No thumbnail exists for dashboard {dashboard_id}")
                return self._trigger_thumbnail_generation(dashboard_id, headers)

            superset_root_url = re.search(r"^(.*?)(?:/api/v\d+)?$", superset_base_url).group(1)
            thumbnail_response = requests.get(
                f"{superset_root_url}{thumbnail_url}",
                headers=headers,
                stream=True,
                timeout=settings.OUTBOUND_HTTP_TIMEOUT,
            )

            if thumbnail_response.ok:
                return StreamingHttpResponse(
                    thumbnail_response.iter_content(chunk_size=None),
                    status=thumbnail_response.status_code,
                    content_type=thumbnail_response.headers.get("Content-Type"),
                )

            logger.error("Failed to read thumbnail (status code %d)", thumbnail_response.status_code)
            return Response(
                {"errorMessage": "Failed to read thumbnail from Superset"}, status=thumbnail_response.status_code
            )

        except Exception:
            logger.exception("Unexpected error in thumbnail generation")
            return Response({"errorMessage": "Internal server error during thumbnail processing"}, status=500)

    def _trigger_thumbnail_generation(self, dashboard_id, headers):
        """Explicitly trigger thumbnail generation if none exists"""
        generate_url = f"{os.getenv('SUPERSET_BASE_URL')}/api/v1/dashboard/{dashboard_id}/thumbnail"
        response = requests.post(generate_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)

        if response.status_code == 202:
            return Response({"message": "Thumbnail generation in progress"}, status=202)
        return Response({"errorMessage": "Failed to generate thumbnail"}, status=response.status_code)


class GetChartThumbnail(SupersetAPI):
    keycloak_scopes = {
        "GET": "chart:read",
    }

    @swagger_auto_schema(
        operation_summary="Get chart thumbnail",
        operation_description="Returns the thumbnail image for a Superset chart. Triggers generation if none exists.",
        tags=["Superset"],
        responses={
            200: openapi.Response(description="Thumbnail image (streaming)"),
            202: "Thumbnail generation in progress",
            500: "Internal server error",
        },
    )
    @team_org_membership_required
    def get(self, request, *args, **kwargs):
        """
        Endpoint for getting chart thumbnail. Mirrors GetThumbnail: the frontend
        cannot fetch Superset's thumbnail_url directly (that requires a Superset
        session cookie the browser never has), so this proxies it with the same
        impersonated, team/org-gated authorization dashboards already use.
        """
        superset_base_url = os.getenv("SUPERSET_BASE_URL")
        chart_id = kwargs["id"]
        chart_meta_url = f"{superset_base_url}/chart/{chart_id}"
        headers = self.authorize({})

        try:
            meta_data_response = requests.get(chart_meta_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)
            if not meta_data_response.ok:
                logger.error("Failed to fetch chart metadata (status code %d)", meta_data_response.status_code)
                return Response(
                    {"errorMessage": "Chart not found or inaccessible"}, status=meta_data_response.status_code
                )

            chart_data = meta_data_response.json()["result"]
            thumbnail_url = chart_data.get("thumbnail_url")

            if not thumbnail_url:
                logger.info(f"No thumbnail exists for chart {chart_id}")
                return self._trigger_thumbnail_generation(chart_id, headers)

            superset_root_url = re.search(r"^(.*?)(?:/api/v\d+)?$", superset_base_url).group(1)
            thumbnail_response = requests.get(
                f"{superset_root_url}{thumbnail_url}",
                headers=headers,
                stream=True,
                timeout=settings.OUTBOUND_HTTP_TIMEOUT,
            )

            if thumbnail_response.ok:
                return StreamingHttpResponse(
                    thumbnail_response.iter_content(chunk_size=None),
                    status=thumbnail_response.status_code,
                    content_type=thumbnail_response.headers.get("Content-Type"),
                )

            logger.error("Failed to read thumbnail (status code %d)", thumbnail_response.status_code)
            return Response(
                {"errorMessage": "Failed to read thumbnail from Superset"}, status=thumbnail_response.status_code
            )

        except Exception:
            logger.exception("Unexpected error in thumbnail generation")
            return Response({"errorMessage": "Internal server error during thumbnail processing"}, status=500)

    def _trigger_thumbnail_generation(self, chart_id, headers):
        """Explicitly trigger thumbnail generation if none exists"""
        generate_url = f"{os.getenv('SUPERSET_BASE_URL')}/chart/{chart_id}/thumbnail"
        response = requests.post(generate_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)

        if response.status_code == 202:
            return Response({"message": "Thumbnail generation in progress"}, status=202)
        return Response({"errorMessage": "Failed to generate thumbnail"}, status=response.status_code)


class GetFavoriteStatus(SupersetAPI):
    """
    API view to get dashboard favorite status for the current user
    """

    keycloak_scopes = {
        "GET": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Get dashboard favorite status",
        operation_description="Returns the favorite status for a list of dashboard IDs for the current user.",
        tags=["Superset"],
        responses={200: openapi.Response(description="Favorite status results"), 400: "No dashboards provided"},
    )
    @team_org_membership_required
    def get(self, request, query=None):
        """
        Endpoint for getting dashboard favorite status for the current user
        """
        if query == "[]" or query is None:
            return Response({"result": "No favorite dashboard were provided"}, status=status.HTTP_400_BAD_REQUEST)
        # The text goes into Superset's URL: it must be a short JSON list of dashboard ids and nothing else (SPEED-1993).
        ids = _favourite_ids(query)
        if ids is None:
            return Response({"errorMessage": "A list of dashboard ids is required"}, status=status.HTTP_400_BAD_REQUEST)

        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/favorite_status/?q=[{','.join(str(i) for i in ids)}]"
        headers = self.authorize({})

        response = requests.get(url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)
        return Response(response.json(), status=response.status_code)  # result.uuid


class AddFavorite(SupersetAPI):
    """
    API view to add a superset dashboard to favorites
    """

    keycloak_scopes = {
        "POST": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Add dashboard to favorites",
        operation_description="Adds a Superset dashboard to the current user's favorites.",
        tags=["Superset"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={"id": openapi.Schema(type=openapi.TYPE_STRING, description="Dashboard ID")},
        ),
        responses={200: openapi.Response(description="Favorite added")},
    )
    @team_org_membership_required
    def post(self, request):
        """
        Endpoint for adding superset dashboard to favorites
        """
        id = parse_id(request.data.get("id", None))
        if id is None:
            return Response({"errorMessage": "A dashboard id is required"}, status=status.HTTP_400_BAD_REQUEST)

        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{id}/favorites/"
        headers = self.authorize(
            {
                "Content-Type": "application/json",
            }
        )

        response = requests.post(
            url,
            json={},
            headers=headers,
            timeout=settings.OUTBOUND_HTTP_TIMEOUT,
        )

        if response.status_code != 200:
            return Response({"errorMessage": response.json()}, status=response.status_code)

        return Response(response.json(), status=status.HTTP_200_OK)


class RemoveFavorite(SupersetAPI):
    """
    API view to remove a superset dashboard from favorites
    """

    keycloak_scopes = {
        "DELETE": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Remove dashboard from favorites",
        operation_description="Removes a Superset dashboard from the current user's favorites.",
        tags=["Superset"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={"id": openapi.Schema(type=openapi.TYPE_STRING, description="Dashboard ID")},
        ),
        responses={200: openapi.Response(description="Favorite removed")},
    )
    @team_org_membership_required
    def delete(self, request):
        """
        Endpoint for removing a superset dashboard from favorites
        """
        id = parse_id(request.data.get("id", None))
        if id is None:
            return Response({"errorMessage": "A dashboard id is required"}, status=status.HTTP_400_BAD_REQUEST)

        url = f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{id}/favorites/"
        headers = self.authorize(
            {
                "Content-Type": "application/json",
            }
        )

        response = requests.delete(
            url,
            json={},
            headers=headers,
            timeout=settings.OUTBOUND_HTTP_TIMEOUT,
        )
        if response.status_code != 200:
            return Response({"errorMessage": response.json()}, status=response.status_code)

        return Response(response.json(), status=status.HTTP_200_OK)


class GuestTokenApi(SupersetAPI):
    """
    API view to get superset guest token
    """

    keycloak_scopes = {
        "POST": "dashboard:read",
    }

    @swagger_auto_schema(
        operation_summary="Get Superset guest token",
        operation_description="Returns a Superset guest token for embedding a dashboard (uses configured guest user credentials).",
        tags=["Superset"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "id": openapi.Schema(type=openapi.TYPE_STRING, description="Dashboard ID or slug"),
                "uuid": openapi.Schema(
                    type=openapi.TYPE_STRING,
                    description="Optional embedded-dashboard uuid; must match the dashboard's embedded config",
                ),
            },
        ),
        responses={200: openapi.Response(description="Guest token")},
    )
    @team_org_membership_required
    def post(self, request):
        """
        Endpoint for getting superset guest token
        """
        # Accept an integer too rather than rejecting a caller who sends the
        # numeric form, but nothing else: the previous default was the
        # ``str`` type itself, which would have been sent on to Superset as
        # if it were an id.
        dashboard_id = request.data.get("id")
        if isinstance(dashboard_id, bool) or not isinstance(dashboard_id, (str, int)):
            return Response(
                {"errorMessage": "A dashboard id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        dashboard_id = str(dashboard_id).strip()
        if not dashboard_id:
            return Response(
                {"errorMessage": "A dashboard id is required"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        headers = self.authorize(
            {
                "Content-Type": "application/json",
            }
        )

        # The minted token names a shared guest account, so nothing inside it
        # identifies the caller. Resolve the dashboard first with the caller's
        # own exchanged token: if Superset will not show it to this user, they
        # do not get a guest token for it either. Without this the request
        # body chose the dashboard.
        try:
            visibility = requests.get(
                f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{dashboard_id}",
                headers=headers,
                timeout=30,
            )
        except requests.RequestException:
            # An unreachable Superset means the decision cannot be made, and
            # an undecidable authorisation is a denial, not a 500 that leaves
            # the caller guessing whether the token was issued.
            log.exception("Cannot verify dashboard %s for this caller; denying", dashboard_id)
            return Response(
                {"errorMessage": "Dashboard not available"},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not visibility.ok:
            log.warning(
                "Refusing a guest token for dashboard %s: Superset answered %s for this caller",
                dashboard_id,
                visibility.status_code,
            )
            return Response(
                {"errorMessage": "Dashboard not available"},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            embedded = requests.get(
                f"{os.getenv('SUPERSET_BASE_URL')}/dashboard/{dashboard_id}/embedded",
                headers=headers,
                timeout=30,
            )
            embedded_config = embedded.json() if embedded.status_code == 200 else None
        except (requests.RequestException, ValueError):
            log.exception("Cannot resolve embedded config for dashboard %s; denying", dashboard_id)
            embedded_config = None

        embedded_result = embedded_config.get("result") if isinstance(embedded_config, dict) else None
        embedded_uuid = embedded_result.get("uuid") if isinstance(embedded_result, dict) else None
        if (
            not isinstance(embedded_uuid, str)
            or not embedded_uuid.strip()
            or ("uuid" in request.data and request.data["uuid"] != embedded_uuid)
        ):
            log.warning("Cannot verify embedded uuid for dashboard %s; denying", dashboard_id)
            return Response(
                {"errorMessage": "Dashboard not available"},
                status=status.HTTP_403_FORBIDDEN,
            )

        rls_rules, restricted, refusal = _guest_rls_rules(request, dashboard_id, headers)
        if refusal is not None:
            return refusal

        payload = {
            "user": {
                "username": os.getenv("SUPERSET_GUEST_USERNAME"),
                "first_name": os.getenv("SUPERSET_GUEST_FIRSTNAME"),
                "last_name": os.getenv("SUPERSET_GUEST_LASTNAME"),
            },
            "resources": [{"type": "dashboard", "id": embedded_uuid}],
            # One always false rule per dataset whose data product this caller
            # may not consume, empty when they may consume all of them.
            "rls": rls_rules,
        }

        csrf_token, csrf_cookies = self.csrf_session()
        if csrf_token:
            headers["X-CSRFToken"] = csrf_token
            headers["X-CSRF-TOKEN"] = csrf_token

        url = f"{os.getenv('SUPERSET_BASE_URL')}/security/guest_token/"
        try:
            response = requests.post(url, json=payload, headers=headers, cookies=csrf_cookies, timeout=30)
        except requests.RequestException:
            log.exception("Guest token request for dashboard %s failed: Superset unreachable", dashboard_id)
            return Response(
                {"errorMessage": "Superset is unavailable"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        if response.status_code != 200:
            log.error(
                "Guest token request failed with code %d: %s",
                response.status_code,
                response.text,
            )
            return Response({"errorMessage": response.json()}, status=response.status_code)

        return Response(
            {**response.json(), "restricted_data_products": restricted},
            status=status.HTTP_200_OK,
        )


class CsrfTokenApi(SupersetAPI):
    """
    API view to get superset csrf token
    """

    permission_classes = [
        AllowAny,
    ]

    @swagger_auto_schema(
        operation_summary="Get Superset CSRF token",
        operation_description="Returns a Superset CSRF token for making authenticated requests from the frontend.",
        tags=["Superset"],
        responses={200: openapi.Response(description="CSRF token")},
    )
    @team_org_membership_required
    def get(self, request):
        """
        Endpoint for getting superset CSRF token
        """
        url = f"{os.getenv('SUPERSET_BASE_URL')}/security/csrf_token/"

        auth_token = self.caller_token()

        headers = {
            "Authorization": f"Bearer {auth_token['access_token']}",
        }

        response = requests.get(url=url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)

        if response.status_code != 200:
            return Response({"errorMessage": response.json()}, status=response.status_code)

        return Response({"data": response.json()}, status=status.HTTP_200_OK)
