import logging
import os
from urllib.parse import urlsplit

from django.core.management.base import BaseCommand

from utils.keycloak_auth import get_keycloak_admin
from utils.superset_urls import compute_superset_urls

logger = logging.getLogger(__name__)


def _is_valid_origin(url: str) -> bool:
    """Reject anything that isn't an absolute http(s) URL with a real host.

    ``webOrigins`` IS the client's CORS allowlist, so a malformed resolved
    value must never reach Keycloak unchecked — that would silently widen
    the boundary instead of just breaking a redirect. This specifically
    guards against a bare ``*`` (or ``*.something``): compute_superset_urls's
    host resolution prepends ``https://`` to any non-empty value missing a
    scheme, so ``*`` becomes ``https://*`` — a URL with a syntactically valid
    but wildcard netloc — before it ever reaches this check.
    """
    try:
        parsed = urlsplit(url)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    return "*" not in parsed.netloc


class Command(BaseCommand):
    help = (
        "Reconcile the Superset OIDC client's redirect/origin/logout URLs in "
        "Keycloak against Superset's actual public URL.\n\n"
        "Keycloak's --import-realm only imports realm.json the first time a realm "
        "is created; every later boot logs 'Realm already exists. Import skipped' "
        "and leaves the stored client config untouched. Superset, by contrast, "
        "rebuilds its redirect_uri on every restart from the incoming request's "
        "host (superset/config/auth/authview.py, via ENABLE_PROXY_FIX and nginx's "
        "forwarded headers) — not from SUPERSET_PUBLIC_URL directly. If the realm's "
        "stored client and the host Superset actually presents ever diverge, the "
        "two drift apart: Superset login fails with 'Invalid parameter: "
        "redirect_uri' (SPEED-875, SPEED-1003), and logout sends users back to the "
        "old host since post.logout.redirect.uris / frontchannel.logout.url drift "
        "the same way. Idempotent, safe to run on every backend start.\n\n"
        "The target URL is resolved via utils.superset_urls.compute_superset_urls, "
        "the same resolver data_product/views.py uses to embed Superset — "
        "NGINX_SUPERSET_DOMAIN_NAME first (what nginx actually serves Superset on, "
        "matching what authview.py's proxy-derived redirect_uri will contain), "
        "falling back to SUPERSET_PUBLIC_URL / SUPERSET_BASE_URL. Keeping both "
        "callers on one resolver is deliberate (SPEED-875 review): answering "
        "'what is Superset's public URL' two different ways in this codebase is "
        "how the original drift went unnoticed.\n\n"
        "redirectUris and webOrigins are replaced wholesale to match realm.json's "
        "single-URL shape for this client; a second URI added by hand outside "
        "this command would be dropped on the next reconciliation."
    )

    def handle(self, *args, **options):
        client_name = os.getenv("SUPERSET_KEYCLOAK_CLIENT_ID")
        public_url, _api_base_url = compute_superset_urls()
        if not client_name or not public_url:
            self.stdout.write(
                self.style.WARNING(
                    "SUPERSET_KEYCLOAK_CLIENT_ID is not set, or Superset's public URL could not "
                    "be resolved (NGINX_SUPERSET_DOMAIN_NAME/NGINX_SUPERSET_GUEST_DOMAIN_NAME/"
                    "SUPERSET_PUBLIC_URL/SUPERSET_BASE_URL all unset); skipping Superset Keycloak "
                    "client reconciliation."
                )
            )
            return

        public_url = public_url.rstrip("/")
        if not _is_valid_origin(public_url):
            self.stdout.write(
                self.style.ERROR(
                    f"Resolved Superset public URL '{public_url}' is not an absolute http(s) URL; "
                    "refusing to reconcile the Superset Keycloak client (it would widen webOrigins)."
                )
            )
            return

        desired = {
            "rootUrl": public_url,
            "baseUrl": public_url,
            "adminUrl": public_url,
            "redirectUris": [f"{public_url}/oauth-authorized/keycloak"],
            "webOrigins": [public_url],
        }
        desired_logout_attrs = {
            "post.logout.redirect.uris": f"{public_url}/login/",
            "frontchannel.logout.url": f"{public_url}/backchannel-logout/",
        }

        keycloak_admin = get_keycloak_admin()
        client_uuid = keycloak_admin.get_client_id(client_name)
        if not client_uuid:
            self.stdout.write(
                self.style.WARNING(f"Keycloak client '{client_name}' not found; skipping reconciliation.")
            )
            return

        current = keycloak_admin.get_client(client_uuid)
        drifted = {field: value for field, value in desired.items() if current.get(field) != value}

        # Attributes is a shared bag holding unrelated Keycloak-managed keys
        # (client.secret.creation.time, backchannel.logout.session.required,
        # ...) alongside the two logout URLs, so only send it when the logout
        # values themselves drifted, and merge onto the current bag rather
        # than replacing it wholesale.
        current_attrs = current.get("attributes") or {}
        drifted_attrs = {key: value for key, value in desired_logout_attrs.items() if current_attrs.get(key) != value}
        if drifted_attrs:
            drifted["attributes"] = {**current_attrs, **drifted_attrs}

        if not drifted:
            self.stdout.write(f"Keycloak client '{client_name}' URLs already match {public_url}.")
            return

        changed_fields = [field for field in drifted if field != "attributes"] + list(drifted_attrs)
        keycloak_admin.update_client(client_uuid, drifted)
        logger.info("Reconciled Keycloak client '%s' fields %s to match %s", client_name, changed_fields, public_url)
        self.stdout.write(
            self.style.SUCCESS(
                f"Reconciled Keycloak client '{client_name}' fields {changed_fields} to match {public_url}."
            )
        )
