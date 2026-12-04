"""The tool catalogue: Core's one rulebook for what an assistant may do (SPEED-1990, RFC 0010).

Core owns ``tool_catalogue.json`` (schema 2.0.0). The MCP server image bundles a
copy of it at build time and must match it byte for byte in content; the
pinned image must carry the same catalogue. A tool that is not in the catalogue cannot be called, an allow-list entry
without a tool cannot exist, and the resolver refuses a call that names no tool,
an unknown or inactive one, or a catalogue version Core does not run.

Catalogue document (schema 2.0.0)::

    version             semantic version of the catalogue. Major: remove or
                        rename a tool, raise its tier. Minor: add a tool or change
                        a shipped tool's scope. Patch: wording and metadata.
    accepted_versions   the versions a server may declare on a call. Always holds
                        ``version``; an older one is listed while servers that
                        carry it are still deployed, in a reviewed Core change.
    tools[]             one entry per tool (fields below).

Tool entry::

    name             ``<group>.<action>``
    module           the Core module that must be enabled
    tier             ``read`` | ``write`` | ``destructive``
    scope            the MCP permission the call needs (``mcp:read`` for read,
                     ``mcp:write`` for write and destructive)
    backend_scope    the Keycloak scope the Core view demands
    annotations      the four MCP hints, all mandatory
    confirmation     ``none`` | ``client_prompt`` | ``portal``
    idempotency      ``natural`` | ``retry_key``
    default_enabled  whether a deployment has the tool on without choosing
    lifecycle        ``{status: active|deprecated|retired, since, ...}``
    product_scope    ``none`` | ``product`` | ``derived``: how gate 7 treats the tool (below)
    result_cap       the most records one answer carries
    endpoints[]      ``{method, pattern, template, example}`` the tool may call

Gate 7 (``mcp.gates``) also classifies calls by tool, never by path shape alone
(SPEED-1362 review). Every tool declares ``product_scope``:

- ``none``: the tool returns no data product's data, so no product decision
  applies.
- ``product``: the tool returns one product's data and its call must name the
  product, whose governing contract and Data Space publications the policy
  then decides.
- ``derived``: the data products behind the answer are known only after
  Superset has been asked, so the endpoint decides gate 7 per product and
  settles it (SPEED-1993).

A tool without a ``product_scope``, or with any other value, is unclassified
and gate 7 denies it. ``data_products.search`` is declared ``product`` but a
search names no single product, so gate 7 denies every call of it, on purpose,
until a follow-up filters its results per product.

Some tools are declared ``none`` although a product can sit behind them. They
stay open at gate 7 until a follow-up (SPEED-1362 review, tracked as a #1569
checklist item that keeps MCP off until it lands): ``contracts.get`` returns one
data contract by its own id, which describes a product's schema and terms, so it
is product-derived metadata that the follow-up must resolve to its product and
decide; the ``processes.*`` tools return DAG definitions, run ids, states, dates
and logs of Airflow DAGs and ``connections.list`` and ``pipelines.list`` the
connections and pipelines, none of them a data product's rows, but a DAG or
pipeline can be derived from a product, which the follow-up must also look at.
``access.my_requests`` returns product names and owner ids, so the follow-up
covers it as well. ``platform.capabilities`` and ``users.me`` return no product
data.

Only reads the file: no Django models, so ``core.settings`` can import it while
the app registry is still loading.
"""

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

CATALOGUE_PATH = Path(__file__).resolve().parent / "tool_catalogue.json"
SCHEMA_MAJOR = 2

TIERS = ("read", "write", "destructive")
CONFIRMATIONS = ("none", "client_prompt", "portal")
IDEMPOTENCY_RULES = ("natural", "retry_key")
LIFECYCLE_STATUSES = ("active", "deprecated", "retired")
# A deprecated tool stays callable; a retired one is refused as inactive.
CALLABLE_STATUSES = frozenset({"active", "deprecated"})
HINTS = ("readOnlyHint", "destructiveHint", "idempotentHint", "openWorldHint")
# A read tool answers a GET, or a POST whose body is a typed request that stays out of URLs and logs
# (the query tools of RFC 0012, SPEED-1992). Neither changes any state.
READ_METHODS = ("GET", "POST")
TIER_SCOPE = {"read": "mcp:read", "write": "mcp:write", "destructive": "mcp:write"}
# Deprecated tools stay at least this many days (RFC 0010, step 1).
DEPRECATION_MIN_DAYS = 90

# Gate 7 class of a tool (``mcp.gates``). ``none``: no product data, no product decision. ``product``: one
# product's data, decided by the product policy (SPEED-1362). ``derived`` (SPEED-1993): the data products
# behind the answer are known only after Superset has been asked, so the endpoint decides gate 7 per product
# and says so with ``gates.settle_derived``; a response that did not is refused by the resolver.
PRODUCT_SCOPE_NONE = "none"
PRODUCT_SCOPE_PRODUCT = "product"
PRODUCT_SCOPE_DERIVED = "derived"
PRODUCT_SCOPES = (PRODUCT_SCOPE_NONE, PRODUCT_SCOPE_PRODUCT, PRODUCT_SCOPE_DERIVED)

TOOL_NAME = re.compile(r"^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$")
SEMVER = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")


@lru_cache
def catalogue() -> dict[str, Any]:
    return json.loads(CATALOGUE_PATH.read_text())


def version() -> str:
    """The catalogue version Core runs."""
    return catalogue()["version"]


def accepted_versions() -> tuple[str, ...]:
    """The versions a server may declare; always includes ``version()``."""
    return tuple(catalogue()["accepted_versions"])


def is_accepted_version(declared: object) -> bool:
    return isinstance(declared, str) and declared in accepted_versions()


def tools() -> list[dict[str, Any]]:
    return list(catalogue()["tools"])


def tool_by_name(name: object) -> dict[str, Any] | None:
    """The catalogue entry of a tool, whatever its lifecycle status, or None when Core has no such tool."""
    if not isinstance(name, str):
        return None
    return next((tool for tool in tools() if tool["name"] == name), None)


def product_scope(tool: dict[str, Any]) -> str | None:
    """The tool's declared gate 7 class, or None when it is missing or unknown."""
    scope = tool.get("product_scope")
    return scope if scope in PRODUCT_SCOPES else None


def is_callable(tool: dict[str, Any]) -> bool:
    """Whether the tool is active or deprecated; a retired tool is inactive."""
    return tool["lifecycle"]["status"] in CALLABLE_STATUSES


def callable_tools() -> list[dict[str, Any]]:
    return [tool for tool in tools() if is_callable(tool)]


def allowed_endpoints() -> list[tuple[str, str, str]]:
    """``(method, path regex without the leading slash, MCP scope)`` per endpoint of a callable tool."""
    return [
        (endpoint["method"], endpoint["pattern"], tool["scope"])
        for tool in callable_tools()
        for endpoint in tool["endpoints"]
    ]


def tool_for(method: str, path: str) -> dict[str, Any] | None:
    """The callable tool that declares this method and path, or None when no tool does."""
    path = path.lstrip("/")
    for tool in callable_tools():
        for endpoint in tool["endpoints"]:
            if endpoint["method"] == method and re.fullmatch(endpoint["pattern"], path):
                return tool
    return None


def owns_endpoint(tool: dict[str, Any], method: str, path: str) -> bool:
    """Whether ``tool`` declares an endpoint that matches this method and path."""
    path = path.lstrip("/")
    return any(
        endpoint["method"] == method and re.fullmatch(endpoint["pattern"], path) for endpoint in tool["endpoints"]
    )


def validate(document: dict[str, Any]) -> list[str]:
    """Every way ``document`` breaks the schema 2.0.0 rules; an empty list means it is valid."""
    errors: list[str] = []
    top = set(document)
    if top != {"version", "accepted_versions", "tools"}:
        errors.append(f"top-level keys must be version, accepted_versions and tools, got {sorted(top)}")
    current = document.get("version")
    if not isinstance(current, str) or not SEMVER.fullmatch(current):
        errors.append(f"version {current!r} is not a semantic version")
    elif int(current.split(".")[0]) != SCHEMA_MAJOR:
        errors.append(f"version {current} is not a {SCHEMA_MAJOR}.x.y catalogue")
    accepted = document.get("accepted_versions")
    if (
        not isinstance(accepted, list)
        or not accepted
        or not all(isinstance(v, str) and SEMVER.fullmatch(v) for v in accepted)
    ):
        errors.append("accepted_versions must be a non-empty list of semantic versions")
    elif current not in accepted:
        errors.append("accepted_versions must include the catalogue version")
    names: set[str] = set()
    for tool in document.get("tools", []):
        errors += [f"{tool.get('name')}: {problem}" for problem in _tool_problems(tool)]
        if tool.get("name") in names:
            errors.append(f"{tool.get('name')}: declared twice")
        names.add(tool.get("name"))
    return errors


def _tool_problems(tool: dict[str, Any]) -> list[str]:
    expected = {
        "name",
        "module",
        "tier",
        "scope",
        "backend_scope",
        "annotations",
        "confirmation",
        "idempotency",
        "default_enabled",
        "lifecycle",
        "product_scope",
        "result_cap",
        "endpoints",
    }
    if set(tool) != expected:
        return [f"fields must be exactly {sorted(expected)}, got {sorted(tool)}"]
    problems: list[str] = []
    if tool["product_scope"] not in PRODUCT_SCOPES:
        problems.append(f"product_scope must be one of {PRODUCT_SCOPES}")
    if not isinstance(tool["name"], str) or not TOOL_NAME.fullmatch(tool["name"]):
        problems.append("name must be <group>.<action> in lower snake case")
    tier = tool["tier"]
    if tier not in TIERS:
        return [*problems, f"tier must be one of {TIERS}"]
    if tool["scope"] != TIER_SCOPE[tier]:
        problems.append(f"a {tier} tool needs scope {TIER_SCOPE[tier]}")
    hints = tool["annotations"]
    if not isinstance(hints, dict) or set(hints) != set(HINTS) or not all(isinstance(v, bool) for v in hints.values()):
        problems.append(f"annotations must carry exactly the four boolean hints {HINTS}")
    else:
        if hints["readOnlyHint"] != (tier == "read"):
            problems.append("readOnlyHint must be true exactly for the read tier")
        if hints["destructiveHint"] != (tier == "destructive"):
            problems.append("destructiveHint must be true exactly for the destructive tier")
    if tool["confirmation"] not in CONFIRMATIONS:
        problems.append(f"confirmation must be one of {CONFIRMATIONS}")
    elif (tier == "read") != (tool["confirmation"] == "none"):
        problems.append("only a read tool has confirmation none")
    elif tier == "destructive" and tool["confirmation"] != "portal":
        problems.append("a destructive tool needs portal confirmation")
    if tool["idempotency"] not in IDEMPOTENCY_RULES:
        problems.append(f"idempotency must be one of {IDEMPOTENCY_RULES}")
    elif tool["idempotency"] != ("natural" if tier == "read" else "retry_key"):
        problems.append("a read tool is naturally idempotent; a write or destructive tool needs a retry key")
    if not isinstance(tool["default_enabled"], bool):
        problems.append("default_enabled must be true or false")
    elif tier == "destructive" and tool["default_enabled"]:
        problems.append("a destructive tool is off by default")
    problems += _lifecycle_problems(tool["lifecycle"])
    if not isinstance(tool["result_cap"], int) or tool["result_cap"] < 1:
        problems.append("result_cap must be a positive integer")
    if not tool["endpoints"]:
        problems.append("a tool needs at least one endpoint")
    for endpoint in tool["endpoints"]:
        if set(endpoint) != {"method", "pattern", "template", "example"}:
            problems.append("an endpoint carries method, pattern, template and example")
        elif tier == "read" and endpoint["method"] not in READ_METHODS:
            problems.append("a read tool may only use GET, or POST for a typed query that changes nothing")
    return problems


def _lifecycle_problems(lifecycle: Any) -> list[str]:
    if not isinstance(lifecycle, dict) or lifecycle.get("status") not in LIFECYCLE_STATUSES:
        return [f"lifecycle.status must be one of {LIFECYCLE_STATUSES}"]
    allowed = {"status", "since"}
    problems: list[str] = []
    if not SEMVER.fullmatch(str(lifecycle.get("since"))):
        problems.append("lifecycle.since must name the catalogue version that added the tool")
    if lifecycle["status"] != "active":
        allowed |= {"deprecated_since", "removable_after"}
        if not (lifecycle.get("deprecated_since") and lifecycle.get("removable_after")):
            problems.append("a deprecated or retired tool states deprecated_since and removable_after (ISO dates)")
    if set(lifecycle) - allowed:
        problems.append(f"lifecycle carries unknown keys {sorted(set(lifecycle) - allowed)}")
    return problems
