import os
import re


def compute_superset_urls():
    """Compute Superset root and API base URLs from env.

    Priority:
      1) NGINX_SUPERSET_DOMAIN_NAME + DOMAIN_SUFFIX -> https://<resolved-host>
      1b) NGINX_SUPERSET_GUEST_DOMAIN_NAME + DOMAIN_SUFFIX (fallback)
      2) SUPERSET_PUBLIC_URL (supports ${DOMAIN_SUFFIX})
      3) SUPERSET_BASE_URL (may include /api/v1) -> strip to root and add /api/v1 for API

    Extracted so every caller that needs "what is Superset's public URL"
    (data product Superset embedding, the Keycloak client URL reconciler,
    ...) resolves it the same way instead of each answering independently
    and silently drifting apart (SPEED-875 review).

    Returns: (superset_root_url, superset_api_base_url)
    """
    try:
        domain_suffix = os.getenv("DOMAIN_SUFFIX", "").strip()

        def resolve_host(value: str) -> str:
            v = (value or "").strip()
            if not v:
                return ""
            # Replace ${DOMAIN_SUFFIX}
            v = re.sub(r"\$\{DOMAIN_SUFFIX\}", domain_suffix, v)
            v = v.lstrip(".") if v.startswith(".") else v
            # Ensure scheme
            if not v.startswith("http://") and not v.startswith("https://"):
                v = f"https://{v}"
            return v

        superset_root_url = ""

        # 1) Primary NGINX external host
        nginx_superset = os.getenv("NGINX_SUPERSET_DOMAIN_NAME", "").strip()
        if not superset_root_url and nginx_superset:
            superset_root_url = resolve_host(nginx_superset)

        # 1b) Guest domain fallback
        if not superset_root_url:
            nginx_guest = os.getenv("NGINX_SUPERSET_GUEST_DOMAIN_NAME", "").strip()
            if nginx_guest:
                superset_root_url = resolve_host(nginx_guest)

        # 2) Public URL fallback
        if not superset_root_url:
            public_url = os.getenv("SUPERSET_PUBLIC_URL", "").strip()
            if public_url:
                superset_root_url = resolve_host(public_url)

        # 3) Legacy base URL (may include /api/v1); use only for shape, never surface :8088 externally
        if not superset_root_url:
            superset_base_url = os.getenv("SUPERSET_BASE_URL", "").strip()
            if superset_base_url:
                root = re.sub(r"/api/v\d+$", "", superset_base_url)
                superset_root_url = resolve_host(root)

        if superset_root_url:
            superset_api_base_url = f"{superset_root_url}/api/v1"
            return superset_root_url, superset_api_base_url
    except Exception:
        pass
    return "", ""
