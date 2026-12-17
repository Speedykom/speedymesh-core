import json
import logging
import os
import re
import sys
from pathlib import Path
from urllib.parse import quote, urlparse, urlsplit

import environ
from django.core.exceptions import ImproperlyConfigured
from django.core.management.utils import get_random_secret_key

from mailer.addresses import is_mail_address as _is_mail_address
from mcp.catalogue import allowed_endpoints as _mcp_allowed_endpoints

# --- Disable Prometheus during management commands ---
MANAGEMENT_COMMANDS = {
    "makemigrations",
    "migrate",
    "showmigrations",
    "createsuperuser",
    "collectstatic",
    "test",
    "create_predefined_domains",
    "create_predefined_tags",
    "regenerate_dataproducts_yaml",
    "regenerate_datacontracts_yaml",
}

if len(sys.argv) > 1 and sys.argv[1] in MANAGEMENT_COMMANDS:
    os.environ["ENABLE_PROMETHEUS"] = "false"
    PROMETHEUS_EXPORT_MIGRATIONS = False
else:
    PROMETHEUS_EXPORT_MIGRATIONS = True

env = environ.Env()

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent
HOP_FILES_DIR = os.path.abspath(os.path.join(BASE_DIR, os.getenv("HOP_TEMPLATE_PATH", "")))
COPY_HOP_FILES_DIR = os.path.abspath(os.path.join(BASE_DIR, os.getenv("HOP_PIPELINE_PATH", "")))

COHIS_BASE_URL = os.getenv("COHIS_BASE_URL")

COHIS_ENABLED = os.getenv("COHIS_ENABLED", "false").lower() in ("1", "true", "yes")

if COHIS_ENABLED and not COHIS_BASE_URL:
    raise ImproperlyConfigured("COHIS_ENABLED is set but COHIS_BASE_URL is not configured.")

# Outbound allowlist for the DHIS2 proxy. "*" allows any host resolving to a
# public address; an empty value denies all outbound requests (fail closed).
DHIS2_ALLOWED_HOSTS = [host.strip().lower() for host in os.getenv("DHIS2_ALLOWED_HOSTS", "").split(",") if host.strip()]

# Saved FHIR connections (connection app) follow the DHIS2 rule: "*" allows
# any host resolving to a public address, empty denies all.
FHIR_ALLOWED_HOSTS = [host.strip().lower() for host in os.getenv("FHIR_ALLOWED_HOSTS", "").split(",") if host.strip()]
# Saved REST API connections, the same rule.
REST_API_ALLOWED_HOSTS = [
    host.strip().lower() for host in os.getenv("REST_API_ALLOWED_HOSTS", "").split(",") if host.strip()
]


def _explicit_host_allowlist(setting_name, raw_value):
    hosts = [host.strip().lower() for host in raw_value.split(",") if host.strip()]
    if "*" in hosts:
        raise ImproperlyConfigured(f"{setting_name} requires explicit hostnames; '*' is refused.")
    return hosts


# ADHMAT shares are issued by known publishers. Empty refuses all; unlike the
# general-purpose connectors, a wildcard is a deployment error.
ADHMAT_ALLOWED_HOSTS = _explicit_host_allowlist("ADHMAT_ALLOWED_HOSTS", os.getenv("ADHMAT_ALLOWED_HOSTS", ""))


def _app_access_destination(setting_name, raw_value):
    """The one fixed address the App access relay sends to, or "" when the relay is off.

    Set by the operator, never by a request. Plain http is allowed because the
    address is normally a service name on the deployment's own network; what is
    refused is anything that could redirect the relay (credentials, a query, a
    fragment) or is not an address at all.
    """
    raw_value = (raw_value or "").strip()
    if not raw_value:
        return ""
    parsed = urlsplit(raw_value)
    try:
        _ = parsed.port
    except ValueError:
        parsed = None
    if (
        parsed is None
        or parsed.scheme not in {"http", "https"}
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
        or "\\" in raw_value
        or any(character.isspace() for character in raw_value)
    ):
        raise ImproperlyConfigured(
            f"{setting_name} must be one http or https address without credentials, query or fragment."
        )
    return raw_value.rstrip("/")


# App access relay (SPEED-2186): Core's backend carries the signed-in admin's
# role grants to ADHMAT. One destination, one relay client, one audience, all
# from configuration. Empty address: the relay is off and the tab is not shown.
APP_ACCESS_ADHMAT_URL = _app_access_destination("APP_ACCESS_ADHMAT_URL", os.getenv("APP_ACCESS_ADHMAT_URL", ""))
APP_ACCESS_ADHMAT_RELAY_CLIENT_ID = os.getenv("APP_ACCESS_ADHMAT_RELAY_CLIENT_ID", "adhmat-relay")
APP_ACCESS_ADHMAT_RELAY_CLIENT_SECRET = os.getenv("APP_ACCESS_ADHMAT_RELAY_CLIENT_SECRET", "")
APP_ACCESS_ADHMAT_AUDIENCE = os.getenv("APP_ACCESS_ADHMAT_AUDIENCE", "adhmat-api")
# One bounded attempt for the exchange and one for the call, never retried.
APP_ACCESS_TIMEOUT_SECONDS = float(os.getenv("APP_ACCESS_TIMEOUT_SECONDS", "5"))

# Saved CSV-at-a-web-address connections, the same rule for the first address.
WEB_FILE_ALLOWED_HOSTS = [
    host.strip().lower() for host in os.getenv("WEB_FILE_ALLOWED_HOSTS", "").split(",") if host.strip()
]

# The host's own DID. The placeholder is only for a deployment that does not take part in a dataspace: on a
# deployment that does, it must resolve (SPEED-1827).
OPERATOR_DID = os.getenv("OPERATOR_DID") or "did:web:example.org"
# Tenant DID naming (ADR 2026-07-31 Decision 2, SPEED-1827), per deployment and never baked into an image.
# A tenant that controls a domain gets the first template ({domain} is that domain); one that does not gets the
# second, under the host's fallback domain ({slug} is made from the organization's name). The fallback domain
# is also what turns public DIDs on: empty, tenants keep the DID IdentityHub makes from its own template.
TENANT_DID_TEMPLATE_OWN_DOMAIN = os.getenv("TENANT_DID_TEMPLATE_OWN_DOMAIN") or "did:web:did.{domain}"
TENANT_DID_TEMPLATE_FALLBACK = os.getenv("TENANT_DID_TEMPLATE_FALLBACK") or "did:web:{fallback_domain}:{slug}"
TENANT_DID_FALLBACK_DOMAIN = os.getenv("TENANT_DID_FALLBACK_DOMAIN", "").strip().lower()
# The public address of a tenant's CredentialService, put in its public DID document in place of the internal one
# IdentityHub wrote. {participant_id} and {host} (the DID host) are filled in. Empty: no CredentialService is listed,
# because the internal address is of no use to a partner and gives away the internal host and the tenant id.
TENANT_DID_CREDENTIAL_SERVICE_TEMPLATE = os.getenv("TENANT_DID_CREDENTIAL_SERVICE_TEMPLATE", "").strip()
# Where the host reads a tenant's DID document from. {participant_id} is IdentityHub's participant context id.
IDENTITYHUB_DID_DOCUMENT_URL = os.getenv(
    "IDENTITYHUB_DID_DOCUMENT_URL", "http://identityhub:10100/api/v1/participants/{participant_id}/did.json"
)

# Sovereign tenant infrastructure (IdentityHub / IssuerService)
IDENTITYHUB_BASE_URL = os.getenv("IDENTITYHUB_BASE_URL", "http://identityhub:15151/api/identity")
IDENTITYHUB_ADMIN_API_KEY = os.getenv("IDENTITYHUB_ADMIN_API_KEY", "")
# An organization is active only once its membership credential is issued (SPEED-1829): how often the credential is
# checked in the background, and how long it may stay pending before the organization shows an error.
CREDENTIAL_POLL_SECONDS = int(os.getenv("CREDENTIAL_POLL_SECONDS", "5"))
CREDENTIAL_ISSUE_TIMEOUT_SECONDS = int(os.getenv("CREDENTIAL_ISSUE_TIMEOUT_SECONDS", "600"))
ISSUERSERVICE_BASE_URL = os.getenv("ISSUERSERVICE_BASE_URL", "http://issuerservice:15152/api/issuer")
ISSUERSERVICE_ADMIN_API_KEY = os.getenv("ISSUERSERVICE_ADMIN_API_KEY", "")
ISSUERSERVICE_PLATFORM_PARTICIPANT_ID = os.getenv("ISSUERSERVICE_PLATFORM_PARTICIPANT_ID", "platform")
# The issuer a deployment is moving away from (SPEED-1850): members still hold its credentials until they are
# re-issued, so suspending them goes there. Empty outside a move.
ISSUERSERVICE_PREVIOUS_BASE_URL = os.getenv("ISSUERSERVICE_PREVIOUS_BASE_URL", "")
ISSUERSERVICE_PREVIOUS_ADMIN_API_KEY = os.getenv("ISSUERSERVICE_PREVIOUS_ADMIN_API_KEY", "")
ISSUERSERVICE_PREVIOUS_PLATFORM_PARTICIPANT_ID = os.getenv("ISSUERSERVICE_PREVIOUS_PLATFORM_PARTICIPANT_ID", "platform")


environ.Env.read_env(os.path.join(BASE_DIR, ".env"))
REDIS_USERNAME = os.getenv("REDIS_USERNAME") or None
REDIS_PASSWORD = os.getenv("REDIS_PASSWORD")


def _redis_url(db=0):
    # The named ACL user (SPEED-1783): Redis rejects a password sent to its passwordless default user.
    credentials = f"{quote(REDIS_USERNAME or '', safe='')}:{quote(REDIS_PASSWORD, safe='')}@" if REDIS_PASSWORD else ""
    return f"redis://{credentials}{os.getenv('REDIS_HOST', 'backend_channels')}:{os.getenv('REDIS_PORT', '6379')}/{db}"


DATASPACE_SIGNING_KEY_PEM = os.getenv("DATASPACE_SIGNING_KEY_PEM", "")

# Access types a data product may carry to be eligible for a dataspace
# publication draft. A "private" product belongs to one person, not the team,
# so it is refused by default. The rule lives only here, so it can change
# without a migration or an API change (SPEED-1267).
DATASPACE_PUBLISHABLE_ACCESS_TYPES = env.list("DATASPACE_PUBLISHABLE_ACCESS_TYPES", default=["public", "teamonly"])
# The dataspaces this organization is part of, as a JSON list of {"id": ..., "label": ...}. The publish wizard
# offers exactly these, and a draft for any other dataspace is refused (SPEED-1298). Empty by default, so no
# draft can be made until a deployment names its dataspaces.


def _dataspace_ids_from_env():
    """The ``DATASPACE_IDS`` value as a list, whatever was typed.

    The value is edited by hand in a deployment's secrets, so a mistake must not stop the whole backend from
    starting: a value that is not valid JSON (a bare id, single quotes) is logged as an error and gives an empty
    list, and a single object is taken as a list of one. Entries inside the list are checked one by one where
    the list is read (``dataspace_approval.dataspaces``).
    """
    raw = os.getenv("DATASPACE_IDS", "").strip()
    if not raw:
        return []
    logger = logging.getLogger("core.settings")
    try:
        value = json.loads(raw)
    except ValueError:
        logger.error(
            'DATASPACE_IDS is not valid JSON, so no dataspace is configured. Use [{"id": "ds-1", "label": "One"}].'
        )
        return []
    if isinstance(value, dict):
        return [value]
    if not isinstance(value, list):
        logger.error("DATASPACE_IDS must be a JSON list of objects, so no dataspace is configured.")
        return []
    return value


DATASPACE_IDS = _dataspace_ids_from_env()

# Dataspace connector authentication (SPEED-1265). The Adapter API is called by
# connectors only, with an OAuth2 client-credentials token from a confidential
# Keycloak client. The backend introspects that token with its own Keycloak
# client (no connector secret is held here) and then checks the token's client
# id against the allow-list. An empty allow-list refuses every call, so merging
# the code alone keeps the Adapter API closed until a connector client and its
# allow-list entry are configured.
DATASPACE_CONNECTOR_CLIENT_IDS = [
    client_id.strip() for client_id in env.list("DATASPACE_CONNECTOR_CLIENT_IDS", default=[]) if client_id.strip()
]

# Dataspace HTTP-PUSH transfer delivery
DATASPACE_TRANSFER_DATA_PLANES = env.list("DATASPACE_TRANSFER_DATA_PLANES", default=["HTTP-PUSH"])
# Never read this from a repo file: it maps token references to bearer tokens (a secret).
DATASPACE_TRANSFER_TOKEN_REFS = env.json("DATASPACE_TRANSFER_TOKEN_REFS", default={})
DATASPACE_TRANSFER_CREDENTIAL_RESOLVER = os.getenv(
    "DATASPACE_TRANSFER_CREDENTIAL_RESOLVER", "dataspace.transfer_credentials.SettingsCredentialResolver"
)
# Local only: allow http:// targets and name hosts the address guard lets through.
DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS = env.bool("DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS", default=False)
DATASPACE_TRANSFER_PRIVATE_TARGET_HOSTS = env.list("DATASPACE_TRANSFER_PRIVATE_TARGET_HOSTS", default=[])
# "refuse" rejects requests that ask for pseudonymization; "record_only" accepts and records that it was not applied.
DATASPACE_TRANSFER_PSEUDONYMIZATION = os.getenv("DATASPACE_TRANSFER_PSEUDONYMIZATION", "refuse")
# Transfer worker: how often it looks for work, the largest payload it sends, and how long a transfer may sit
# in PROVISIONING or STARTED before it counts as interrupted (longer than the worst-case send).
DATASPACE_TRANSFER_POLL_SECONDS = env.int("DATASPACE_TRANSFER_POLL_SECONDS", default=5)
DATASPACE_TRANSFER_MAX_BYTES = env.int("DATASPACE_TRANSFER_MAX_BYTES", default=100 * 1024 * 1024)
DATASPACE_TRANSFER_LEASE_SECONDS = env.int("DATASPACE_TRANSFER_LEASE_SECONDS", default=900)
# How the tenant's connector is told about a decision on a request the tenant sent (SPEED-1294). The default
# does nothing beyond the status change: the connector claims requests from the queue.
DATASPACE_CONNECTOR_MANAGEMENT = os.getenv(
    "DATASPACE_CONNECTOR_MANAGEMENT", "dataspace.connector_management.QueueConnectorManagement"
)
# How long a manager has to accept or refuse an agreement before the request expires, how long a connector may stay
# silent on a request it claimed before the request fails, and how often `--loop` looks (SPEED-1294).
DATASPACE_AGREEMENT_ACCEPT_HOURS = env.int("DATASPACE_AGREEMENT_ACCEPT_HOURS", default=168)
DATASPACE_CONNECTOR_SILENCE_HOURS = env.int("DATASPACE_CONNECTOR_SILENCE_HOURS", default=24)
DATASPACE_EXPIRY_POLL_SECONDS = env.int("DATASPACE_EXPIRY_POLL_SECONDS", default=300)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", get_random_secret_key())


DEVELOPMENT_MODE = env.bool("DEVELOPMENT_MODE", True)

# SECURITY WARNING: don't run with debug turned on in production!
# defaults to DEVELOPMENT_MODE
DEBUG = env.bool("DEBUG", False)


def _refuse_local_only_transfer_settings(debug, allow_insecure, private_hosts):
    """Refuse the two local-only data delivery settings when the platform runs in production.

    They switch off the rules that keep a shared data product from being sent to a plain ``http`` address or to
    an internal one. A laptop or a test deployment runs with ``DEBUG`` on and keeps them for the local demo;
    anywhere else the platform refuses to start, so no deployment file can quietly open an unsafe route.
    """
    if debug:
        return
    refused = []
    if allow_insecure:
        refused.append("DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS (data could be sent to a plain http address)")
    if private_hosts:
        refused.append("DATASPACE_TRANSFER_PRIVATE_TARGET_HOSTS (data could be sent to internal addresses)")
    if refused:
        raise ImproperlyConfigured(
            "These settings are for a local demo only and are refused when the platform runs in production: "
            + "; ".join(refused)
            + ". Remove them from the deployment, or run a local or test deployment with DEBUG on."
        )


_refuse_local_only_transfer_settings(
    DEBUG, DATASPACE_TRANSFER_ALLOW_INSECURE_TARGETS, DATASPACE_TRANSFER_PRIVATE_TARGET_HOSTS
)


ALLOWED_HOSTS = env.list("ALLOWED_HOSTS", default=[])

CORS_ORIGIN_WHITELIST = env.list(
    "CORS_ORIGIN_WHITELIST",
    default=["http://localhost:3000", "http://localhost:8000"],
)


def _valid_service_url(value):
    try:
        parsed = urlparse(value)
        _ = parsed.port
    except ValueError:
        return False
    return bool(
        parsed.scheme in {"http", "https"}
        and parsed.hostname
        and parsed.username is None
        and parsed.password is None
        and not parsed.query
        and not parsed.fragment
        and "\\" not in value
        and not any(character.isspace() for character in value)
    )


def _valid_public_origin(value):
    if not _valid_service_url(value):
        return False
    parsed = urlparse(value)
    local_http = parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"}
    return bool((parsed.scheme == "https" or local_http) and not parsed.path.rstrip("/"))


GIS_STUDIO_PUBLIC_URL = os.getenv("GIS_STUDIO_PUBLIC_URL", "").rstrip("/")
GIS_STUDIO_INTERNAL_URL = os.getenv("GIS_STUDIO_INTERNAL_URL", "").rstrip("/")
GIS_EMBED_HOST_ID = os.getenv("GIS_EMBED_HOST_ID", "")
GIS_EMBED_ISSUER_CLIENT_ID = os.getenv("GIS_EMBED_ISSUER_CLIENT_ID", "core-gis-embed-issuer")
GIS_EMBED_ISSUER_CLIENT_SECRET = os.getenv("GIS_EMBED_ISSUER_CLIENT_SECRET", "")
GIS_PRODUCT_MAP_READER_CLIENT_ID = os.getenv("GIS_PRODUCT_MAP_READER_CLIENT_ID", "core-gis-product-map-reader")
GIS_PRODUCT_MAP_READER_CLIENT_SECRET = os.getenv("GIS_PRODUCT_MAP_READER_CLIENT_SECRET", "")
GIS_EMBED_USER_SCOPE = os.getenv("GIS_EMBED_USER_SCOPE", "gis:embed")
GIS_DECIDER_CLIENT_ID = os.getenv("GIS_DECIDER_CLIENT_ID", "gis-core-product-decider")
GIS_EMBED_MAX_LIVE_GRANTS = env.int("GIS_EMBED_MAX_LIVE_GRANTS", default=20)
if GIS_EMBED_MAX_LIVE_GRANTS <= 0:
    raise ImproperlyConfigured("GIS_EMBED_MAX_LIVE_GRANTS must be positive")

_gis_realm = os.getenv("KEYCLOAK_REALM", "")
_gis_keycloak_internal = os.getenv("KEYCLOAK_INTERNAL_URL", "").rstrip("/")
_gis_keycloak_public = os.getenv("KEYCLOAK_PUBLIC_URL", "").rstrip("/")
_gis_realm_path = f"/realms/{quote(_gis_realm, safe='')}" if _gis_realm else ""
GIS_STUDIO_TOKEN_URL = (
    f"{_gis_keycloak_internal}{_gis_realm_path}/protocol/openid-connect/token"
    if _gis_keycloak_internal and _gis_realm_path
    else ""
)
GIS_DECISION_SERVICE_AUTH = {
    "ISSUER": f"{_gis_keycloak_public}{_gis_realm_path}" if _gis_keycloak_public and _gis_realm_path else "",
    "JWKS_URL": (
        f"{_gis_keycloak_internal}{_gis_realm_path}/protocol/openid-connect/certs"
        if _gis_keycloak_internal and _gis_realm_path
        else ""
    ),
    "AUDIENCE": "speedymesh-core-api",
}
GIS_STUDIO_CONFIGURED = bool(
    all(
        (
            GIS_STUDIO_PUBLIC_URL,
            GIS_STUDIO_INTERNAL_URL,
            GIS_EMBED_HOST_ID,
            GIS_EMBED_ISSUER_CLIENT_ID,
            GIS_EMBED_ISSUER_CLIENT_SECRET,
            GIS_PRODUCT_MAP_READER_CLIENT_ID,
            GIS_PRODUCT_MAP_READER_CLIENT_SECRET,
            GIS_EMBED_USER_SCOPE,
            GIS_DECIDER_CLIENT_ID,
            GIS_STUDIO_TOKEN_URL,
            GIS_DECISION_SERVICE_AUTH["ISSUER"],
            GIS_DECISION_SERVICE_AUTH["JWKS_URL"],
        )
    )
    and _valid_public_origin(GIS_STUDIO_PUBLIC_URL)
    and _valid_service_url(GIS_STUDIO_INTERNAL_URL)
    and _valid_service_url(GIS_STUDIO_TOKEN_URL)
    and re.fullmatch(r"[A-Za-z0-9._:-]{1,255}", GIS_EMBED_HOST_ID)
)
if os.getenv("GIS_STUDIO_ENABLED", "false").lower() in {"1", "true"} and not GIS_STUDIO_CONFIGURED:
    logging.getLogger(__name__).warning(
        "GIS Studio is enabled but its configuration is incomplete; the module will remain disabled."
    )

# Throttles keep Django's default local cache. Decision results use a separate
# Redis database only when Core already has a Redis host; otherwise the
# authorization check is recomputed on every call.
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
GIS_DECISION_CACHE_ALIAS = None
_core_redis_host = os.getenv("REDIS_HOST", "").strip()
if _core_redis_host:
    GIS_DECISION_CACHE_ALIAS = "gis_embed_decisions"
    CACHES[GIS_DECISION_CACHE_ALIAS] = {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": _redis_url(2),
        "TIMEOUT": 10,
    }

CONTROLLABLE_APPS = {
    "ai_model": "AI_MODEL_ENABLED",
    "datahub": "DATAHUB_ENABLED",
    "backup": "BACKUP_ENABLED",
    "supersets": "SUPERSETS_ENABLED",
    "shared_datasets": "SHARED_DATASETS_ENABLED",
    "dataspace": "DATASPACE_ENABLED",
    "gis_embed": "GIS_STUDIO_ENABLED",
}

# URL prefix each controllable app is mounted under, for the apps whose
# product/URL naming differs from their Python package name (kebab-case
# URLs, or "superset" the product vs. "supersets" the package). Apps not
# listed here are mounted at their own name, same as datahub/backup/ai_model.
CONTROLLABLE_APP_URL_PREFIXES = {
    "supersets": "superset",
    "shared_datasets": "shared-datasets",
    "gis_embed": "gis",
}

# supersets, shared_datasets and dataspace were unconditionally installed
# before they became controllable; default them to enabled so a deployment
# that never sets the new toggle keeps today's behavior unchanged. datahub/
# backup/ai_model are opt-in integrations and keep defaulting to disabled.
_CONTROLLABLE_APPS_DEFAULT_ENABLED = {"supersets", "shared_datasets", "dataspace"}

ENABLED_APPS = [
    app_name
    for app_name, env_var in CONTROLLABLE_APPS.items()
    if os.getenv(env_var, "true" if app_name in _CONTROLLABLE_APPS_DEFAULT_ENABLED else "false").lower()
    in {"1", "true"}
    and (app_name != "gis_embed" or GIS_STUDIO_CONFIGURED)
]

CLAMAV_HOST = os.getenv("CLAMAV_HOST", "clamav")
CLAMAV_PORT = int(os.getenv("CLAMAV_PORT", "3310"))
# Socket timeout for ClamAV exchanges: pyclamd's default is None, which lets a
# hung/truncated scanner block a worker forever. A bounded timeout fails the
# scan closed (the views return 503 when the scanner does not reply in time).
CLAMAV_TIMEOUT_SECONDS = int(os.getenv("CLAMAV_TIMEOUT_SECONDS", "10"))
# Bounded (connect, read) timeout for outbound requests.* calls so a hung
# upstream cannot block a worker forever.
OUTBOUND_HTTP_CONNECT_TIMEOUT = float(os.getenv("OUTBOUND_HTTP_CONNECT_TIMEOUT_SECONDS", "5"))
OUTBOUND_HTTP_READ_TIMEOUT = float(os.getenv("OUTBOUND_HTTP_READ_TIMEOUT_SECONDS", "30"))
OUTBOUND_HTTP_TIMEOUT = (OUTBOUND_HTTP_CONNECT_TIMEOUT, OUTBOUND_HTTP_READ_TIMEOUT)
# Application definition

INSTALLED_APPS = [
    "daphne",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "api",
    "accounts",
    "process",
    "pipeline",
    "hop",
    "rest_framework.authtoken",
    "rest_framework",
    "django_filters",
    "corsheaders",
    "drf_yasg",
    "storages",
    "rest_framework_swagger",
    "data_product",
    "notification",
    "tag",
    "domain",
    "data_contract",
    "access_request",
    "badge_counts",
    "organization",
    "users",
    "team",
    "policy_team",
    "data_lineage",
    "audit_log",
    "invitations",
    "dashboard",
    "tour_assistant",
    "app_access",
    "tenant_mgmt",
    "dataspace_approval",
    # Persistence must remain registered for cascades and protected relations,
    # even when the module's routes and background work are disabled.
    "dataspace",
    "gis_embed",
    "platform_gate",
    "search",
    "ai_fabric",
    "mcp",
    "connection",
    *(app for app in ENABLED_APPS if app not in {"dataspace", "gis_embed"}),
]

MIDDLEWARE = [
    # first, so a request id is set before anything else logs (SPEED-662)
    "core.request_id.RequestIDMiddleware",
    # In front of corsheaders: the MCP OAuth facade's browser clients get their
    # own CORS answer, whatever the portal's settings below say (SPEED-1477)
    "mcp.cors.MCPBrowserClientCORSMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    # Outside every middleware and view that can answer a GIS route, so none of
    # their answers (401, 403, 404, 503) can be cached
    "gis_embed.middleware.GISNoStoreMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    # Directly before CurrentUserMiddleware: swaps a grant's Keycloak token in
    # for allow-listed calls from the MCP server, refuses the rest (SPEED-1358)
    "mcp.resolver.MCPSessionResolverMiddleware",
    "core.current_user_middleware.CurrentUserMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "core.middleware.KeycloakMiddleware",
    "core.middleware.AppControlMiddleware",
    "core.middleware.CopilotRequestSizeMiddleware",
    "core.user_id.UserIdMiddleware",
    "django.middleware.gzip.GZipMiddleware",
    "core.throttling.TooManyRequestsWatcher",
]

# Conditionally add django_prometheus (only in dev and prod environments)
if os.getenv("ENABLE_PROMETHEUS", "false").strip().lower() in ("1", "true", "yes"):
    INSTALLED_APPS.insert(0, "django_prometheus")
    MIDDLEWARE.insert(0, "django_prometheus.middleware.PrometheusBeforeMiddleware")
    MIDDLEWARE.append("django_prometheus.middleware.PrometheusAfterMiddleware")

ROOT_URLCONF = "core.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

SWAGGER_SETTINGS = {
    "SECURITY_DEFINITIONS": {
        "Bearer": {
            "type": "apiKey",
            "name": "Authorization",
            "in": "header",
            "description": 'JWT Authorization header using the Bearer scheme. Example: "Bearer your_token_here"',
        }
    },
    "USE_SESSION_AUTH": False,
    "DEFAULT_MODEL_RENDERING": "example",
    "DOC_EXPANSION": "none",
    "VALIDATOR_URL": None,
    "JSON_EDITOR": True,
}

SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# --- Production security hardening ----------------------------------------
# default ON whenever DEBUG is off
_PROD = not DEBUG

# HTTP -> HTTPS redirect is already enforced at the nginx edge
SECURE_SSL_REDIRECT = env.bool("SECURE_SSL_REDIRECT", False)

SESSION_COOKIE_SECURE = env.bool("SESSION_COOKIE_SECURE", _PROD)
CSRF_COOKIE_SECURE = env.bool("CSRF_COOKIE_SECURE", _PROD)
SESSION_COOKIE_HTTPONLY = True
SECURE_CONTENT_TYPE_NOSNIFF = True

SECURE_HSTS_SECONDS = env.int("SECURE_HSTS_SECONDS", 31536000 if _PROD else 0)
SECURE_HSTS_INCLUDE_SUBDOMAINS = env.bool("SECURE_HSTS_INCLUDE_SUBDOMAINS", _PROD)
SECURE_HSTS_PRELOAD = env.bool("SECURE_HSTS_PRELOAD", _PROD)

# WSGI_APPLICATION = "core.wsgi.application"
ASGI_APPLICATION = "core.asgi.application"

DATABASES = {
    "default": {
        "ENGINE": os.getenv("DB_ENGINE", "django.db.backends.postgresql"),
        "USER": os.getenv("DB_USER"),
        "PASSWORD": os.getenv("DB_PASSWORD"),
        "NAME": os.getenv("DB_NAME"),
        "PORT": os.getenv("DB_PORT"),
        "HOST": os.getenv("DB_HOST"),
    }
}


AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.CommonPasswordValidator",
    },
    {
        "NAME": "django.contrib.auth.password_validation.NumericPasswordValidator",
    },
]

# Internationalization
# https://docs.djangoproject.com/en/3.1/topics/i18n/

LANGUAGE_CODE = "en-us"

TIME_ZONE = "UTC"

USE_I18N = True

USE_L10N = True

USE_TZ = True

# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/3.1/howto/static-files/

STATIC_ROOT = os.path.join(BASE_DIR, "staticfiles")

STATIC_URL = "/static/"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Structured logging with request-id correlation (SPEED-662). Every line
# carries the id set by core.request_id.RequestIDMiddleware, so one request's
# frontend report, nginx line and Django logs can be grepped together.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "request_id": {"()": "core.request_id.RequestIDLogFilter"},
    },
    "formatters": {
        "structured": {
            "format": "%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "filters": ["request_id"],
            "formatter": "structured",
        },
    },
    "root": {"handlers": ["console"], "level": os.getenv("LOG_LEVEL", "INFO")},
    "loggers": {
        # request-scoped app logs and Django's own request errors, correlated
        "request": {"handlers": ["console"], "level": "INFO", "propagate": False},
        "django.request": {"handlers": ["console"], "level": "ERROR", "propagate": False},
        # The governed DataLens decisions. Their own level, so a deployment that
        # raises LOG_LEVEL above INFO does not silently lose the audit trail.
        "ai_fabric.audit": {"handlers": ["console"], "level": "INFO", "propagate": False},
    },
}

# The throttles every view runs in production and dev. Named here so a test
# can assert the list after the runner has emptied DEFAULT_THROTTLE_CLASSES
# (see TESTING below).
THROTTLE_CLASSES = [
    "core.throttling.KeycloakAnonRateThrottle",
    "core.throttling.KeycloakUserRateThrottle",
    "core.throttling.KeycloakScopedRateThrottle",
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        # 'rest_framework.authentication.BasicAuthentication',
        "rest_framework.authentication.SessionAuthentication",
        "rest_framework.authentication.TokenAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": ("core.permissions.IsKeycloakAuthenticated",),
    # Keycloak-aware throttles: our bearer tokens never populate request.user,
    # so the stock throttles would key every token request off the client IP
    # (all users behind one NAT sharing a bucket). These key off the verified
    # token subject instead, IP only for genuinely anonymous callers. See
    # core/throttling.py and SPEED-659.
    "DEFAULT_THROTTLE_CLASSES": THROTTLE_CLASSES,
    # Rate limits are a server-side brake against request storms / retry loops.
    # The previous default (user: 150/sec ≈ 13M req/day) was effectively no
    # limit. The user rate is a generous ceiling — a single portal page fires a
    # burst of calls (per-widget data + N+1 permission checks), so it must stay
    # high enough to absorb that; the tight limits live on the scoped endpoints
    # (auth, uploads, hop start), not the global user rate. Every rate is
    # overridable per deployment via env.
    "DEFAULT_THROTTLE_RATES": {
        "anon": env.str("THROTTLE_ANON", default="120/min"),
        "user": env.str("THROTTLE_USER", default="100/sec"),
        "auth": env.str("THROTTLE_AUTH", default="10/min"),
        "upload": env.str("THROTTLE_UPLOAD", default="30/min"),
        "hop": env.str("THROTTLE_HOP", default="30/min"),
        "search": env.str("THROTTLE_SEARCH", default="30/min"),
        # Governed Pipeline Copilot generations, per user: the limit the removed
        # Pipeline Broker enforced. Each one holds a reservation, a worker thread
        # and an upstream connection for as long as it streams.
        "copilot_generate": env.str("THROTTLE_COPILOT_GENERATE", default="30/min"),
        "platform_gate": env.str("THROTTLE_PLATFORM_GATE", default="10/min"),
        # Anonymous dynamic client registration of the MCP OAuth facade, per client IP.
        "mcp_register": env.str("THROTTLE_MCP_REGISTER", default="10/hour"),
        "gis_embed": env.str("THROTTLE_GIS_EMBED", default="30/min"),
        "gis_decisions": env.str("THROTTLE_GIS_DECISIONS", default="120/min"),
        "gis_invalid_grant": env.str("THROTTLE_GIS_INVALID_GRANT", default="10/min"),
        # The public AI Fabric readiness probe, per client IP: every call reaches
        # the governance service, so an anonymous caller must not become its load.
        "ai_fabric_health": env.str("THROTTLE_AI_FABRIC_HEALTH", default="20/min"),
        # Starting a product's validation again, per person and product (SPEED-1865).
        "validation_run": env.str("THROTTLE_VALIDATION_RUN", default="6/min"),
    },
    # nginx is the one and only reverse proxy in front of the backend
    "NUM_PROXIES": 1,
    "DEFAULT_SCHEMA_CLASS": "rest_framework.schemas.coreapi.AutoSchema",
    "EXCEPTION_HANDLER": "core.exceptions.exception_handler",
}

# In diagnostic mode, disable throttle *enforcement*: throttle history
# accumulates in the shared cache across the suite and would 429 unrelated
# callers. The configured rates stay in DEFAULT_THROTTLE_RATES;
# only the classes are cleared so no request is throttled.
# Production and dev keep the limits in force.
TESTING = ("test" in sys.argv) or ("pytest" in sys.modules)
if TESTING:
    REST_FRAMEWORK["DEFAULT_THROTTLE_CLASSES"] = []

CORS_ALLOW_ALL_ORIGINS = env.bool("CORS_ORIGIN_ALLOW_ALL", False)
# TooManyRequestsWatcher middleware: warn after N 429s within W seconds, per process.
TOO_MANY_REQUESTS_WARN_AFTER = int(os.getenv("TOO_MANY_REQUESTS_WARN_AFTER", "10"))
TOO_MANY_REQUESTS_WARN_WINDOW_SECONDS = float(os.getenv("TOO_MANY_REQUESTS_WARN_WINDOW_SECONDS", "30"))

CORS_ALLOW_CREDENTIALS = True
CORS_ALLOWED_ORIGINS = CORS_ORIGIN_WHITELIST
# The audit trail export marks a file cut at its limit in these headers; the page
# calls the API from another origin and reads them.
CORS_EXPOSE_HEADERS = [
    "X-Request-ID",
    "X-Audit-Export-Limit",
    "X-Audit-Export-Total",
    "X-Audit-Export-Truncated",
]

CSRF_TRUSTED_ORIGINS = env.list("CSRF_TRUSTED_ORIGINS", default=["https://portal.example.org"])

# Excempt list - URL paths that doesn't need Keycloak Authorization
KEYCLOAK_BEARER_AUTHENTICATION_EXEMPT_PATHS = [
    r"^admin(/|$)",
    r"^static(/|$)",
    r"^metrics/?$",
    r"^accounts(/|$)",
    r"^api/external/v1/exposed(/|$)",
    r"^api/auth/token/?$",
    r"^api/auth/login/?$",
    r"^api/auth/key-auth/?$",
    r"^api/auth/request-verify/?$",
    r"^api/auth/me/?$",
    r"^api/auth/logout/?$",
    # Nginx auth_request uses this narrow endpoint to revoke direct legacy
    # Hop editor routes during migration. It returns only 204/403 and receives
    # its route identity from an internal Nginx subrequest, not a browser.
    r"^api/hop/proxy-access/?$",
    r"^api/auth/password/?$",
    r"^api/superset/csrf/token/?$",
    r"^swagger(/|$)",
    # These carry the invitation token in the path (invitations/urls.py), and the
    # person following the link has no account yet, so the pattern has to cover
    # the token segment. Without it the exemption never matched a real request
    # and every invited user got 401. One segment only: nothing else under
    # invitations/ becomes public.
    r"^api/invitations/validate/[^/]+/?$",
    r"^api/invitations/accept/[^/]+/?$",
    # The AI Fabric service routes. Both are reached by machines, not browsers,
    # so neither carries a human Keycloak token: the exchange authenticates with
    # a Keycloak service JWT through FabricServiceJWTAuthentication and still
    # requires the data-product:exchange scope, and health returns readiness
    # only. Without these the middleware rejects both with a flat 403 before DRF
    # authentication runs, because neither view declares keycloak_scopes.
    # The workspace service APIs (session binding, and the catalogue and
    # authorization routes that follow) use the same service JWT and one scope each.
    # Narrow by design: nothing else under api/ai-fabric/ becomes public.
    r"^api/ai-fabric/health/?$",
    r"^api/ai-fabric/internal/data-product-exchange/?$",
    r"^api/ai-fabric/internal/datalens/session-binding/?$",
    r"^api/ai-fabric/internal/datalens/catalogue/?$",
    r"^api/ai-fabric/internal/datalens/authorize/?$",
    r"^api/dataproduct/[^/]+/datalens-publish-chart/?$",
    r"^api/datalens/available-products/?$",
    # The DataLens launch-consume endpoint authenticates with the
    # portal-signed launch token in the body/header (X-SpeedyMesh-DataLens-Token
    # or launch_token), not with a Keycloak bearer same pattern as the
    # publish endpoint above. It must stay exempt so DataLens can exchange the
    # ?speedymesh_launch=<token> bearer for a session exactly once.
    r"^api/dataproduct/[^/]+/datalens-consume-launch/?$",
    r"^api/datacontract/webhooks/minio/?$",
    # The Adapter API is called by dataspace connectors, never by screens or
    # people (ADR 2026-09-24 §7). Its six paths bypass the Keycloak bearer/UMA
    # middleware so that connector client-credentials tokens — which carry no
    # data-product:read UMA scope — can authenticate through the Adapter API's
    # own DRF authentication and allow-list classes instead (SPEED-1265).
    r"^api/dataspace/assets/?$",
    r"^api/dataspace/assets/[^/]+/policy/?$",
    r"^api/dataspace/assets/[^/]+/?$",
    r"^api/dataspace/transfers/?$",
    r"^api/dataspace/transfers/[^/]+/?$",
    r"^api/dataspace/audit/?$",
    # The connector's routes for the requests a tenant sent (SPEED-1712), same reason as above.
    r"^api/dataspace/outgoing-requests/?$",
    r"^api/dataspace/outgoing-requests/[^/]+/?$",
    r"^api/dataspace/outgoing-requests/[^/]+/claim/?$",
    r"^api/dataspace/outgoing-requests/[^/]+/report/?$",
    # DID documents (SPEED-1827): an outside partner looks them up without any token, by design. nginx
    # (the DID routing configuration) rewrites /.well-known/did.json on a DID host to exactly these two routes; the view
    # answers only for a DID this host serves.
    r"^api/did-resolve/[^/]+/did\.json$",
    r"^api/did-resolve/[^/]+/[a-z0-9-]+/did\.json$",
    # The platform gate's unlock form (SPEED-1144): the visitor has no token
    # yet, that is the point. The view checks the gate credentials itself.
    r"^api/platform-gate/unlock/?$",
    # The MCP OAuth facade's discovery documents and client registration
    # (SPEED-1326): agents find and register with the facade before any user
    # has signed in. One exact route each; the rest of api/mcp/ stays behind
    # the bearer. The views answer 404 while MCP_ENABLED is off.
    r"^\.well-known/oauth-protected-resource/api/mcp$",
    r"^\.well-known/oauth-authorization-server/api/mcp/oauth$",
    r"^\.well-known/openid-configuration/api/mcp/oauth$",
    r"^api/mcp/oauth/\.well-known/openid-configuration$",
    r"^api/mcp/oauth/register/$",
    # The facade's own OAuth endpoints: the browser (authorize, callback,
    # consent) and the agent (token, revoke) carry no Keycloak bearer; the
    # introspection endpoint checks the MCP server's service JWT itself.
    r"^api/mcp/oauth/(authorize|callback|consent|token|revoke|introspect)/$",
    # Airflow fetches a pipeline run's connection secrets here; the view
    # accepts only the CONNECTION_RUNTIME_TOKEN bearer (connection/permissions.py).
    r"^api/connections/internal/runtime/?$",
    # GIS authenticates this service-only callback with its dedicated
    # client-credentials JWT. Browser/user tokens cannot satisfy that view.
    r"^api/internal/v1/gis/product-decisions/?$",
]
# Platform gate (SPEED-1144): nginx keeps every hostname behind a
# maintenance page until the browser carries the unlock cookie; the unlock
# endpoint (platform_gate/views.py) checks these. Closed unless PLATFORM_GATE
# is exactly "0".
PLATFORM_GATE = env.str("PLATFORM_GATE", default="1") != "0"
PLATFORM_GATE_USER = env.str("PLATFORM_GATE_USER", default="Speedykom-Admin")
PLATFORM_GATE_PASSWORD = env.str("PLATFORM_GATE_PASSWORD", default="")
PLATFORM_GATE_COOKIE_SECRET = env.str("PLATFORM_GATE_COOKIE_SECRET", default="")
PLATFORM_GATE_COOKIE_NAME = "platform_gate"
PLATFORM_GATE_COOKIE_DOMAIN = "." + env.str("DOMAIN_SUFFIX", default="")
PLATFORM_GATE_COOKIE_MAX_AGE = 30 * 24 * 3600

CONFIG_DIR = os.path.join(os.path.dirname(__file__), os.pardir)
KEYCLOAK_CONFIG = {
    "KEYCLOAK_REALM": os.getenv("KEYCLOAK_REALM"),
    "KEYCLOAK_CLIENT_ID": os.getenv("CLIENT_ID"),
    "KEYCLOAK_DEFAULT_ACCESS": "DENY",  # DENY or ALLOW
    "KEYCLOAK_METHOD_VALIDATE_TOKEN": "INTROSPECT",
    # Runtime launchers must set both URLs explicitly. Compose maps the
    # deployment-level variables to these backend process-level names.
    # Browser-reachable issuer URL, including an optional legacy context path.
    "KEYCLOAK_PUBLIC_URL": os.getenv("KEYCLOAK_PUBLIC_URL"),
    # Service-to-service URL, including an optional legacy context path.
    "KEYCLOAK_INTERNAL_URL": os.getenv("KEYCLOAK_INTERNAL_URL"),
    "KEYCLOAK_CLIENT_SECRET_KEY": os.getenv("CLIENT_SECRET"),
    "KEYCLOAK_ADMIN_USERNAME": os.getenv("KEYCLOAK_ADMIN_USERNAME"),
    "KEYCLOAK_ADMIN_PASSWORD": os.getenv("KEYCLOAK_ADMIN_PASSWORD"),
    "KEYCLOAK_REDIRECT_URI": os.getenv("KEYCLOAK_REDIRECT_URI"),
}

# Browser-facing governance facade configuration for the DataLens endpoints.
AI_GOVERNANCE = {
    "ENABLED": env.bool("AI_GOVERNANCE_ENABLED", False),
    # Kept for the existing DataLens endpoints. New AI Fabric integrations
    # must read their own feature entry from AI_FABRIC_FEATURES below rather
    # than changing this legacy default globally.
    "DEPLOYMENT_ENABLED": env.bool("DATA_LENS_ENABLED", False),
    "BASE_URL": os.getenv("AI_GOVERNANCE_URL", "http://ai-governance:8000"),
    "TOKEN_URL": os.getenv("AI_GOVERNANCE_TOKEN_URL", ""),
    "CLIENT_ID": os.getenv("AI_GOVERNANCE_CLIENT_ID", "speedymesh-core"),
    "CLIENT_SECRET": os.getenv("AI_GOVERNANCE_CLIENT_SECRET", ""),
    "SCOPE": os.getenv(
        "AI_GOVERNANCE_SCOPE",
        "ai-session:create ai-session:read ai-access:read ai-admin:read ai-admin:write",
    ),
    "FEATURE_ID": os.getenv("AI_GOVERNANCE_FEATURE_ID", "datalens"),
    "CONTEXT_SCHEMA": os.getenv("AI_GOVERNANCE_CONTEXT_SCHEMA", "datalens/2"),
    "DEPLOYMENT_ID": os.getenv("AI_GOVERNANCE_DEPLOYMENT_ID", "default"),
    "TIMEOUT_SECONDS": float(os.getenv("AI_GOVERNANCE_TIMEOUT_SECONDS", "5")),
    "VERIFY_TLS": env.bool("AI_GOVERNANCE_VERIFY_TLS", True),
    "DATA_PRODUCTS_BUCKET": os.getenv("DATA_PRODUCTS_BUCKET", "data-products"),
}

# Opt-in governed DataLens launch (features.ai_fabric_datalens). Off, the
# default and the fail-closed value, keeps the portal-signed launch; on, the
# launch token comes from an AI Governance session. Unset or unparsable never
# turns it on.
AI_FABRIC_DATALENS_ENABLED = env.bool("AI_FABRIC_DATALENS_ENABLED", False)

# Server-owned feature configuration. A browser must never choose a feature's
# context schema, deployment or enablement flag. Keeping this separate from the
# single DataLens compatibility configuration above lets Core govern more than
# one feature.
AI_FABRIC_FEATURES = json.loads(
    os.getenv(
        "AI_FABRIC_FEATURES_JSON",
        json.dumps(
            {
                "datalens": {
                    "enabled": env.bool("DATA_LENS_ENABLED", False),
                    "context_schema": os.getenv("AI_GOVERNANCE_CONTEXT_SCHEMA", "datalens/2"),
                    "deployment_id": os.getenv("AI_GOVERNANCE_DEPLOYMENT_ID", "default"),
                },
                "pipeline_copilot": {
                    "enabled": env.bool("AI_FABRIC_PIPELINE_COPILOT_ENABLED", False),
                    "context_schema": "copilot/1",
                    "deployment_id": os.getenv("AI_GOVERNANCE_DEPLOYMENT_ID", "default"),
                },
                # Agent access through the MCP server (SPEED-1356): gates 1 to 5
                # of ADR 2026-10-09 §5, evaluated at consent and on every tool
                # call. Off unless the manifest's features.mcp renders MCP_ENABLED.
                # Access-only (SPEED-1355): no budget, every call admitted against
                # the person's request limits and recorded as a call event.
                "mcp": {
                    "enabled": env.bool("MCP_ENABLED", False),
                    "context_schema": "mcp/1",
                    "deployment_id": os.getenv("AI_GOVERNANCE_DEPLOYMENT_ID", "default"),
                    "governance_mode": "access_only",
                },
            }
        ),
    )
)

# Governed Pipeline Copilot. The published Copilot image cannot call
# Governance itself, so Core is its governed gateway: it holds the Copilot's
# own service principal (speedymesh-pipeline-copilot, never Core's) and makes
# every reserve/commit/release/audit call on the feature's behalf around the
# relayed generation. Supplied through the service environment.
AI_FABRIC_PIPELINE_COPILOT = {
    "CLIENT_ID": os.getenv("AI_FABRIC_PIPELINE_COPILOT_CLIENT_ID", "speedymesh-pipeline-copilot"),
    "CLIENT_SECRET": os.getenv("AI_FABRIC_PIPELINE_COPILOT_CLIENT_SECRET", ""),
    "SCOPE": os.getenv(
        "AI_FABRIC_PIPELINE_COPILOT_SCOPE",
        "ai-session:read ai-budget:reserve ai-budget:commit ai-model-policy:read ai-audit:write ai-execution:consume",
    ),
    "BASE_URL": os.getenv("PIPELINE_COPILOT_BASE_URL", "http://pipeline-copilot:8000"),
    "MODEL_ALIAS": os.getenv("AI_FABRIC_PIPELINE_COPILOT_MODEL_ALIAS", "default"),
    # One generation is a chain of model calls (guard, planner, writer,
    # explainer), each capped at 4096 output tokens by the image.
    "MAX_OUTPUT_TOKENS": int(os.getenv("AI_FABRIC_PIPELINE_COPILOT_MAX_OUTPUT_TOKENS", "16384")),
    # Fixed system-prompt/tool overhead the image adds to every generation.
    "PROMPT_OVERHEAD_TOKENS": int(os.getenv("AI_FABRIC_PIPELINE_COPILOT_PROMPT_OVERHEAD_TOKENS", "6000")),
    "STREAM_TIMEOUT_SECONDS": float(os.getenv("AI_FABRIC_PIPELINE_COPILOT_STREAM_TIMEOUT_SECONDS", "300")),
    # Wall-clock cap on one relayed generation. STREAM_TIMEOUT_SECONDS only
    # bounds the silence between bytes, so an upstream that keeps sending
    # heartbeats would otherwise hold the reservation and the connection forever.
    "STREAM_DEADLINE_SECONDS": float(os.getenv("AI_FABRIC_PIPELINE_COPILOT_STREAM_DEADLINE_SECONDS", "600")),
    "RELAY_TIMEOUT_SECONDS": float(os.getenv("AI_FABRIC_PIPELINE_COPILOT_RELAY_TIMEOUT_SECONDS", "30")),
    # A commit that fails for a transient reason (network, timeout, 5xx) is
    # retried with the same request id, waiting BACKOFF, then twice that, and so
    # on. Only the first attempt runs before the response is sent; the waits run
    # on a background thread, so they do not delay the browser.
    "COMMIT_ATTEMPTS": int(os.getenv("AI_FABRIC_PIPELINE_COPILOT_COMMIT_ATTEMPTS", "3")),
    "COMMIT_RETRY_BACKOFF_SECONDS": float(os.getenv("AI_FABRIC_PIPELINE_COPILOT_COMMIT_RETRY_BACKOFF_SECONDS", "0.5")),
}

AI_FABRIC_FEATURE_CATALOG = json.loads(
    os.getenv(
        "AI_FABRIC_FEATURE_CATALOG_JSON",
        json.dumps(
            [
                {
                    "feature_id": "datalens",
                    "label": "DataLens",
                    "description": "Chat-to-chart analytics workspace.",
                },
                {
                    "feature_id": "pipeline_copilot",
                    "label": "Pipeline Copilot",
                    "description": "Pipeline authoring and repair assistant.",
                },
                {
                    "feature_id": "mcp",
                    "label": "MCP agent access",
                    "description": "Assistant clients acting for a user through the SpeedyMesh MCP server.",
                },
            ]
        ),
    )
)

# MCP OAuth facade (SPEED-1326, ADR 2026-10-09 §2-§3). features.mcp in the
# manifest renders MCP_ENABLED; off, the default, every facade endpoint answers
# 404. MCP_PUBLIC_URL is the API origin agents reach, without a trailing slash:
# the protected resource is <origin>/api/mcp, the issuer <origin>/api/mcp/oauth.
MCP_ENABLED = env.bool("MCP_ENABLED", False)
MCP_PUBLIC_URL = env.str("MCP_PUBLIC_URL", default="").rstrip("/")
# With MCP_ENABLED on, mcp.checks refuses to start without an https
# MCP_PUBLIC_URL (http only on a loopback host) or without a valid AEAD_KEY.
# Grants, codes and token hashes; the Keycloak tokens under a grant are
# encrypted with AEAD_KEY. Defaults to the backend's existing Redis.
MCP_REDIS_URL = env.str(
    "MCP_REDIS_URL",
    default=_redis_url(),
)
MCP_ACCESS_TOKEN_TTL = 30 * 60
MCP_REFRESH_TOKEN_TTL = env.int("MCP_REFRESH_TOKEN_TTL", 7 * 24 * 3600)  # capped by the Keycloak session
MCP_CODE_TTL = 60
MCP_PENDING_TTL = 10 * 60
# Private-use URI schemes (RFC 8252 §7.1) a native agent may register as its
# redirect; anything else must be https or http on a loopback address.
MCP_REDIRECT_SCHEMES = env.list("MCP_REDIRECT_SCHEMES", default=["cursor"])
# Client ID Metadata Documents (SPEED-1398, ADR §3): an https client_id URL is
# fetched from a public address with these limits. A usable document is cached
# for the first TTL, a failed fetch is remembered for the second.
MCP_CLIENT_METADATA_MAX_BYTES = env.int("MCP_CLIENT_METADATA_MAX_BYTES", 5 * 1024)
MCP_CLIENT_METADATA_TIMEOUT_SECONDS = env.float("MCP_CLIENT_METADATA_TIMEOUT_SECONDS", 5.0)
MCP_CLIENT_METADATA_CACHE_TTL = env.int("MCP_CLIENT_METADATA_CACHE_TTL", 5 * 60)
MCP_CLIENT_METADATA_FAILURE_TTL = env.int("MCP_CLIENT_METADATA_FAILURE_TTL", 60)
# The only principal that may introspect MCP tokens and call Core for a grant
# (ADR §4). In AI_FABRIC_SERVICE_PRINCIPALS_JSON it holds exactly one scope,
# the MCP-only MCP_SERVICE_SCOPE (mcp:introspect); mcp.resolver refuses it otherwise.
MCP_SERVICE_PRINCIPAL = env.str("MCP_SERVICE_PRINCIPAL", default="svc-speedymesh-mcp")
# The AI Fabric check of gates 1 to 5 runs synchronously at consent and on every
# tool call, so it gets its own short timeout (ADR §5); a timeout denies with a
# retryable AI_GOVERNANCE_UNAVAILABLE.
MCP_GOVERNANCE_TIMEOUT_SECONDS = env.float("MCP_GOVERNANCE_TIMEOUT_SECONDS", 2.0)
# The release of a call's lease (SPEED-1355) runs after the view, so what it takes is added to every admitted
# answer. A lease that is not released expires on its own (120 s), so this is shorter than the admission's.
MCP_GOVERNANCE_RELEASE_TIMEOUT_SECONDS = env.float("MCP_GOVERNANCE_RELEASE_TIMEOUT_SECONDS", 1.0)
MCP_SERVICE_SCOPE = "mcp:introspect"
# Core endpoints the MCP server may call for a grant (SPEED-1358, ADR §4), one
# entry per tool: (method, path regex without the leading slash, MCP scope the
# grant needs). Built from backend/mcp/tool_catalogue.json, the copy of the
# catalogue contract (SPEED-1361); the two must agree when
# the allow-list and the catalogue disagree. mcp.resolver excludes exempt and
# self-authenticating paths anyway.
MCP_ALLOWED_ENDPOINTS: list[tuple[str, str, str]] = _mcp_allowed_endpoints()
# Refused MCP claims without a verified MCP service credential, per caller
# address and fixed window (SPEED-1444, mcp.refusal_limit): up to this many are
# audited one by one, the rest of the window gets 429 and one summary row. DRF
# rate notation; mcp.checks refuses to start with an invalid value.
MCP_REFUSAL_RATE = env.str("MCP_REFUSAL_RATE", default="60/min")
# The caller's address as nginx sends it to Core (the /api/mcp zones' rule); REMOTE_ADDR when absent.
MCP_CALLER_ADDR_HEADER = "HTTP_X_SPEEDYMESH_CALLER_ADDR"
# AI Fabric feature evaluated at consent (SPEED-1356); unconfigured denies.
MCP_FABRIC_FEATURE_ID = "mcp"
# The assistant's process tools (SPEED-1996, RFC 0016): a run of one process by one user waits this
# long after the previous one and is capped per day; task log text (the log tool and the diagnosis
# excerpt) can hold printed data rows, so it is off until a deployment switches it on.
PROCESS_AGENT_TRIGGER_COOLDOWN_SECONDS = env.int("PROCESS_AGENT_TRIGGER_COOLDOWN_SECONDS", 60)
PROCESS_AGENT_TRIGGER_DAILY_CAP = env.int("PROCESS_AGENT_TRIGGER_DAILY_CAP", 20)
PROCESS_AGENT_LOGS_ENABLED = env.bool("PROCESS_AGENT_LOGS_ENABLED", False)
MCP_ADMIN_ROLE = "super_admin"

# Governed analytical queries on ClickHouse through Core (SPEED-1992, RFC 0012,
# backend/agent_query). The deployment opts in: MCP_DATA_QUERY_ENABLED is off by
# default because results leave the deployment through the assistant (residency).
MCP_DATA_QUERY_ENABLED = env.bool("MCP_DATA_QUERY_ENABLED", False)
# The dedicated read-only identity (airflow/plugins/speedymesh/agent_user.py,
# clickhouse/users.d/agent_query.xml), over ClickHouse's HTTP interface.
# Never the admin account. mcp.checks refuses to start with the switch on and
# any of URL, USER, PASSWORD or DATABASE missing.
CLICKHOUSE_AGENT = {
    "URL": env.str("CLICKHOUSE_AGENT_URL", default=""),
    "USER": env.str("CLICKHOUSE_AGENT_USER", default="speedymesh_agent"),
    "PASSWORD": env.str("CLICKHOUSE_AGENT_PASSWORD", default=""),
    "DATABASE": env.str("CLICKHOUSE_AGENT_DATABASE", default=""),
    "TIMEOUT_SECONDS": env.float("CLICKHOUSE_AGENT_TIMEOUT_SECONDS", 15.0),
}
# Caps of one answer and the daily budget of one grant (RFC 0012 "Safety and
# access rules"; the budget numbers are its starting guesses to size in a load test).
MCP_QUERY_MAX_ROWS = env.int("MCP_QUERY_MAX_ROWS", 100)
MCP_QUERY_MAX_GROUPS = env.int("MCP_QUERY_MAX_GROUPS", 200)
MCP_QUERY_MAX_RESPONSE_BYTES = env.int("MCP_QUERY_MAX_RESPONSE_BYTES", 256 * 1024)
# Groups looked at before small ones are dropped on a sensitive product.
MCP_QUERY_FETCH_LIMIT = env.int("MCP_QUERY_FETCH_LIMIT", 1000)
# Queries one Core process runs at once, and how long another waits for a slot before QUERY_BUSY. ClickHouse
# caps the shared agent user at 4 across processes (clickhouse/users.d/agent_query.xml); keep this at or
# below it.
MCP_QUERY_CONCURRENCY = env.int("MCP_QUERY_CONCURRENCY", 4)
MCP_QUERY_QUEUE_SECONDS = env.float("MCP_QUERY_QUEUE_SECONDS", 5.0)
MCP_QUERY_DAILY_ROWS = env.int("MCP_QUERY_DAILY_ROWS", 2000)
MCP_QUERY_DAILY_CALLS = env.int("MCP_QUERY_DAILY_CALLS", 200)

# Dashboards and charts through the gateway (SPEED-1993, RFC 0013, backend/supersets/agent*.py). The metadata
# tools (list, get, charts) follow the ``supersets`` module; reading a chart's numbers is data leaving the
# deployment through the assistant, so ``dashboards.chart_data`` needs this switch (off by default) and the
# owner's ``agentQuery`` level on every product behind the chart. Superset is called as the user, with the
# exchanged token released after every call.
MCP_DASHBOARD_DATA_ENABLED = env.bool("MCP_DASHBOARD_DATA_ENABLED", False)
# Dashboards examined for one list call (each costs a dataset lookup in Superset) and the wall-clock budget.
MCP_DASHBOARD_LIST_SCAN = env.int("MCP_DASHBOARD_LIST_SCAN", 100)
MCP_DASHBOARD_LIST_SECONDS = env.float("MCP_DASHBOARD_LIST_SECONDS", 20.0)
# One Superset call, a chart's saved query, and the most bytes read from one answer.
MCP_SUPERSET_TIMEOUT_SECONDS = env.float("MCP_SUPERSET_TIMEOUT_SECONDS", 10.0)
MCP_CHART_DATA_TIMEOUT_SECONDS = env.float("MCP_CHART_DATA_TIMEOUT_SECONDS", 20.0)
MCP_SUPERSET_MAX_BYTES = env.int("MCP_SUPERSET_MAX_BYTES", 4 * 1024 * 1024)
# Chart-data calls one grant may have in flight (RFC 0013: two) and how long a counter outlives a crashed call.
MCP_CHART_DATA_CONCURRENCY = env.int("MCP_CHART_DATA_CONCURRENCY", 2)
MCP_CHART_DATA_SLOT_SECONDS = env.int("MCP_CHART_DATA_SLOT_SECONDS", 60)

AI_FABRIC_SERVICE_AUTH = {
    "ISSUER": os.getenv("AI_FABRIC_SERVICE_ISSUER", ""),
    "JWKS_URL": os.getenv("AI_FABRIC_SERVICE_JWKS_URL", ""),
    "AUDIENCE": os.getenv("AI_FABRIC_SERVICE_AUDIENCE", "speedymesh-core-api"),
    "PRINCIPALS": json.loads(os.getenv("AI_FABRIC_SERVICE_PRINCIPALS_JSON", "{}")),
    "CLOCK_SKEW_SECONDS": 60,
}


def _resolve_keycloak_ssl_verify():
    """What to pass as ``verify=`` on every Keycloak call (SPEED-536 / SPEED-888).

    The backend's Keycloak clients passed ``verify=False``, so any certificate
    was accepted on a channel that carries admin credentials and tokens.

    airflow/webserver_config.py already implements this, and its docstring
    names this setting as the shared shape: an explicit CA bundle wins,
    otherwise verification is on unless it is switched off on purpose. Keeping
    the two in step is the point - the platform gets one mechanism, not two.
    ``requests`` accepts either a bool or a path.

    Only local development needs the bundle, because it terminates TLS with a
    self-signed CA. Dev and production use real certificates, where the system
    trust store is already correct and no path has to be configured.
    """
    bundle = os.getenv("KEYCLOAK_CA_BUNDLE", "").strip()
    if bundle:
        if not os.path.isfile(bundle):
            # Fail at import rather than leaving it to requests, which raises
            # an OSError on the first login and reads like an unrelated crash.
            raise ImproperlyConfigured(
                f"KEYCLOAK_CA_BUNDLE points at {bundle!r}, which is not a readable file "
                "inside this container. Fix the path or the mount; refusing to "
                "start with an unverifiable Keycloak channel."
            )
        return bundle

    return not env.bool("KEYCLOAK_DISABLE_SSL_VERIFICATION", False)


KEYCLOAK_CA_BUNDLE = os.getenv("KEYCLOAK_CA_BUNDLE", "")
KEYCLOAK_SSL_VERIFY = _resolve_keycloak_ssl_verify()

DEFAULT_FILE_STORAGE = "storages.backends.s3boto3.S3Boto3Storage"

MEDIA_ROOT = os.path.join(BASE_DIR, "media")

MINIO_ACCESS_KEY = os.getenv("MINIO_ACCESS_KEY")
MINIO_SECRET_KEY = os.getenv("MINIO_SECRET_KEY")
MINIO_BUCKET_NAME = os.getenv("MINIO_BUCKET")
MINIO_ENDPOINT = os.getenv("MINIO_URL")

# MinIO bucket names
DATA_CONTRACTS_BUCKET_NAME = os.getenv("DATA_CONTRACTS_BUCKET", "data-contracts")
DATA_PRODUCTS_BUCKET_NAME = os.getenv("DATA_PRODUCTS_BUCKET", "data-products")

# EMAIL TRANSMISSION SETTINGS


def _mail_settings(environ):
    """Read the deployment's MAIL_* keys into Django's EMAIL_* settings.

    SPEED-1949: there are no defaults. A deployment that sets no mail server gets
    an empty host, and mailer.backends refuses to send rather than sending
    through a server nobody configured (this used to fall back to Gmail).
    An unparseable port or unknown encryption is kept as invalid, not guessed,
    so the backend refuses it too.
    """
    port = environ.get("MAIL_PORT", "").strip()
    encryption = environ.get("MAIL_ENCRYPTION", "").strip().lower()
    user = environ.get("MAIL_USER", "").strip()
    # The sender. Unset or empty, the login is the sender (a mailbox login, as
    # with Gmail). Set where the login is not an address: Postmark's is a token.
    # Anything that is not an address leaves the sender empty, so a token login
    # never reaches MAIL_FROM_ADDRESS or DEFAULT_FROM_EMAIL; mailer.backends then
    # refuses to send.
    from_address = environ.get("MAIL_FROM_ADDRESS", "").strip() or user
    if not _is_mail_address(from_address):
        from_address = ""
    from_name = environ.get("MAIL_FROM_NAME", "Speedymesh")
    return {
        "EMAIL_HOST": environ.get("MAIL_HOST", "").strip(),
        "EMAIL_PORT": int(port) if port.isdigit() else None,
        "MAIL_ENCRYPTION": encryption,
        "EMAIL_USE_TLS": encryption == "tls",
        "EMAIL_USE_SSL": encryption == "ssl",
        "EMAIL_HOST_USER": user,
        "EMAIL_HOST_PASSWORD": environ.get("MAIL_PASSWORD", ""),
        "MAIL_FROM_ADDRESS": from_address,
        "DEFAULT_FROM_EMAIL": f"{from_name} <{from_address}>" if from_address else "",
    }


_MAIL = _mail_settings(os.environ)

# Every mail goes through this backend; it refuses when the keys above are incomplete.
EMAIL_BACKEND = "mailer.backends.ConfiguredSMTPBackend"
EMAIL_HOST = _MAIL["EMAIL_HOST"]
EMAIL_PORT = _MAIL["EMAIL_PORT"]
MAIL_ENCRYPTION = _MAIL["MAIL_ENCRYPTION"]
EMAIL_USE_TLS = _MAIL["EMAIL_USE_TLS"]
EMAIL_USE_SSL = _MAIL["EMAIL_USE_SSL"]
EMAIL_HOST_USER = _MAIL["EMAIL_HOST_USER"]
EMAIL_HOST_PASSWORD = _MAIL["EMAIL_HOST_PASSWORD"]
MAIL_FROM_ADDRESS = _MAIL["MAIL_FROM_ADDRESS"]
# Django hands this to smtplib
EMAIL_TIMEOUT = int(os.getenv("MAIL_TIMEOUT", "10"))
DEFAULT_FROM_EMAIL = _MAIL["DEFAULT_FROM_EMAIL"]


def _refuse_mail_login_without_tls(password, use_tls, use_ssl):
    """Refuse to start when the mail password would be sent without TLS (SPEED-1950).

    Django logs in whenever a user and a password are set, whether or not the
    connection is encrypted. mailer.backends refuses such a send, but only once a
    mail is sent; this stops the deployment at start instead, also for an empty,
    unset or unknown MAIL_ENCRYPTION. A relay that needs no login can still run
    without TLS: leave MAIL_PASSWORD empty. The message names the keys, never
    their values.
    """
    if password and not (use_tls or use_ssl):
        raise ImproperlyConfigured(
            "MAIL_PASSWORD is set but MAIL_ENCRYPTION is neither 'tls' nor 'ssl', so the mail "
            "password would be sent without encryption. Set MAIL_ENCRYPTION to tls or ssl, or leave "
            "MAIL_PASSWORD empty for a relay that needs no login. Refusing to start."
        )


_refuse_mail_login_without_tls(EMAIL_HOST_PASSWORD, EMAIL_USE_TLS, EMAIL_USE_SSL)

AWS_ACCESS_KEY_ID = MINIO_ACCESS_KEY
AWS_SECRET_ACCESS_KEY = MINIO_SECRET_KEY
AWS_STORAGE_BUCKET_NAME = MINIO_BUCKET_NAME
AWS_S3_ENDPOINT_URL = MINIO_ENDPOINT
AWS_DEFAULT_ACL = None
AWS_QUERYSTRING_AUTH = False
AWS_S3_FILE_OVERWRITE = False
AWS_DEFAULT_REGION = "us-east-1"
AWS_S3_SECURE_URLS = False
AWS_S3_VERIFY = False
# This is the actual per-file upload acceptance limit. The Django memory
# settings below remain spooling/form-data settings, not file-size validation.
UPLOAD_MAX_FILE_SIZE_BYTES = env.int("UPLOAD_MAX_FILE_SIZE_BYTES", default=104857600)
if UPLOAD_MAX_FILE_SIZE_BYTES <= 0:
    raise ValueError("UPLOAD_MAX_FILE_SIZE_BYTES must be a positive integer")
DATA_UPLOAD_MAX_MEMORY_SIZE = 104857600  # multipart non-file fields only
FILE_UPLOAD_MAX_MEMORY_SIZE = 104857600  # memory-to-disk spooling threshold

CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {
            "hosts": [_redis_url()],
        },
    }
}

# The Redis URLs above carry the password, and Django's debug page lists settings by name.
DEFAULT_EXCEPTION_REPORTER_FILTER = "core.debug_filter.RedisSafeReporterFilter"

APPEND_SLASH = False
PROMETHEUS_METRICS_EXPORT_PORT = 8128
PROMETHEUS_METRICS_EXPORT_ADDRESS = "0.0.0.0"

PROMETHEUS_METRICS_BASIC_AUTH_USER = os.getenv("PROMETHEUS_METRICS_BASIC_AUTH_USER", "")
PROMETHEUS_METRICS_BASIC_AUTH_PASSWORD = os.getenv("PROMETHEUS_METRICS_BASIC_AUTH_PASSWORD", "")

COPILOT_MAX_GENERATE_REQUEST_BYTES = env.int("COPILOT_MAX_GENERATE_REQUEST_BYTES", default=4194304)
if COPILOT_MAX_GENERATE_REQUEST_BYTES <= 0:
    raise ValueError("COPILOT_MAX_GENERATE_REQUEST_BYTES must be a positive integer")
