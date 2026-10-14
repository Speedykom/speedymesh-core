"""Sign-in methods shared by the HTTP connectors (FHIR, REST API).

Each method is a set of form fields, the headers a test request signs in
with, and the Hop variables the template's fetch step reads
(SM_CONN_<key>_AUTH_TYPE, ..._USERNAME and so on).
"""

import requests

from .base import Field
from .network import check_https_url

TIMEOUT_SECONDS = 15

AUTH_NONE = "none"
AUTH_BASIC = "basic"
AUTH_BEARER = "bearer"
AUTH_API_KEY = "api_key"
AUTH_OAUTH = "oauth_client_credentials"

LABELS = {
    AUTH_NONE: "No sign-in",
    AUTH_BASIC: "Username and password",
    AUTH_BEARER: "Access token",
    AUTH_API_KEY: "API key",
    AUTH_OAUTH: "OAuth client credentials",
}

KEY_IN_HEADER = "header"
KEY_IN_QUERY = "query"


def fields(methods, scope_placeholder=""):
    """The sign-in method select and the fields each of ``methods`` shows."""
    shown = []
    if AUTH_BASIC in methods:
        shown += [
            Field("username", "Username", show_if={"auth_type": (AUTH_BASIC,)}),
            Field("password", "Password", kind="password", secret=True, show_if={"auth_type": (AUTH_BASIC,)}),
        ]
    if AUTH_BEARER in methods:
        shown.append(
            Field("token", "Access token", kind="password", secret=True, show_if={"auth_type": (AUTH_BEARER,)})
        )
    if AUTH_API_KEY in methods:
        shown += [
            Field(
                "api_key_in",
                "Send the key as",
                kind="select",
                default=KEY_IN_HEADER,
                options=((KEY_IN_HEADER, "A request header"), (KEY_IN_QUERY, "A query parameter")),
                show_if={"auth_type": (AUTH_API_KEY,)},
            ),
            Field(
                "api_key_name",
                "Header or parameter name",
                default="X-API-Key",
                placeholder="X-API-Key",
                help="For KoboToolbox use Authorization, with the key written as: Token <your key>.",
                show_if={"auth_type": (AUTH_API_KEY,)},
            ),
            Field("api_key", "API key", kind="password", secret=True, show_if={"auth_type": (AUTH_API_KEY,)}),
        ]
    if AUTH_OAUTH in methods:
        shown += [
            Field(
                "token_url",
                "Token URL",
                kind="url",
                placeholder="https://auth.example.org/oauth2/token",
                show_if={"auth_type": (AUTH_OAUTH,)},
            ),
            Field("client_id", "Client ID", show_if={"auth_type": (AUTH_OAUTH,)}),
            Field("client_secret", "Client secret", kind="password", secret=True, show_if={"auth_type": (AUTH_OAUTH,)}),
            Field(
                "scope",
                "Scope",
                required=False,
                placeholder=scope_placeholder,
                show_if={"auth_type": (AUTH_OAUTH,)},
            ),
        ]
    select = Field(
        "auth_type",
        "Sign-in method",
        kind="select",
        default=AUTH_NONE,
        options=tuple((method, LABELS[method]) for method in methods),
    )
    return (select, *shown)


def request_auth(values, allowed_hosts):
    """``(headers, params, auth)`` that sign a test request in.

    Fetches an OAuth token when needed. Raises PermissionError when the token
    URL refuses, UnsafeHostError when it is not allowed, and
    requests.RequestException when it cannot be reached.
    """
    auth_type = values.get("auth_type", AUTH_NONE)
    if auth_type == AUTH_BASIC:
        return {}, {}, (values["username"], values["password"])
    if auth_type == AUTH_BEARER:
        return {"Authorization": f"Bearer {values['token']}"}, {}, None
    if auth_type == AUTH_API_KEY:
        if values.get("api_key_in") == KEY_IN_QUERY:
            return {}, {values["api_key_name"]: values["api_key"]}, None
        return {values["api_key_name"]: values["api_key"]}, {}, None
    if auth_type == AUTH_OAUTH:
        check_https_url(values["token_url"], allowed_hosts)
        data = {"grant_type": "client_credentials"}
        if values.get("scope"):
            data["scope"] = values["scope"]
        response = requests.post(
            values["token_url"],
            data=data,
            auth=(values["client_id"], values["client_secret"]),
            timeout=TIMEOUT_SECONDS,
            allow_redirects=False,
        )
        if response.status_code != 200:
            raise PermissionError("The token URL refused the client ID or secret.")
        try:
            token = (response.json() or {}).get("access_token")
        except ValueError:
            token = None
        if not token:
            raise PermissionError("The token URL answered without an access token.")
        return {"Authorization": f"Bearer {token}"}, {}, None
    return {}, {}, None


def hop_variables(values):
    """What a template's fetch step signs in with, under the shared SM_CONN_ names."""
    auth_type = values.get("auth_type", AUTH_NONE)
    variables = {"SM_CONN_BASE_URL": values["base_url"], "SM_CONN_AUTH_TYPE": auth_type}
    if auth_type == AUTH_BASIC:
        variables.update(SM_CONN_USERNAME=values["username"], SM_CONN_PASSWORD=values["password"])
    elif auth_type == AUTH_BEARER:
        variables["SM_CONN_TOKEN"] = values["token"]
    elif auth_type == AUTH_API_KEY:
        variables.update(
            SM_CONN_API_KEY_IN=values.get("api_key_in") or KEY_IN_HEADER,
            SM_CONN_API_KEY_NAME=values["api_key_name"],
            SM_CONN_API_KEY=values["api_key"],
        )
    elif auth_type == AUTH_OAUTH:
        variables.update(
            SM_CONN_TOKEN_URL=values["token_url"],
            SM_CONN_CLIENT_ID=values["client_id"],
            SM_CONN_CLIENT_SECRET=values["client_secret"],
            SM_CONN_SCOPE=values.get("scope") or "",
        )
    return variables
