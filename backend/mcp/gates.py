"""The gates of ADR 2026-10-09 §5 that Core decides for MCP.

Gates 1 to 5 come from the AI Fabric feature ``mcp`` (SPEED-1356):
``fabric_denial`` reads one access decision and names the gate that denied, for
consent (``mcp.facade``) and for every tool call (``mcp.resolver``) alike.
Gate 6 is the unchanged ``keycloak_scopes`` and UMA chain.

Gate 5 has two halves (ADR §5, "entitlement and the user's own opt-in"), and
both end in ``USER_OPT_OUT``: the user's Fabric entitlement, read here by
``fabric_denial`` at the level ``user``, and the personal opt-in of
``user_opted_in``, the user's own switch "my account and data are reachable
by agents" (SPEED-1360, ``mcp.models.AgentAccessOptIn``), read at consent by
``subject_opted_in`` as well.

Gate 7, agent access in the product's governing data contract (SPEED-1357)
and the Data Space term (SPEED-1362), denial code ``AGENT_ACCESS_DENIED``, is
classified by the MCP tool the call names, as declared in the tool catalogue
(``mcp.catalogue``). A tool declared ``product_scope: none`` returns no
product's data, so gate 7 allows it. A tool declared ``product_scope:
product`` must name its product in the call and needs both the contract and
every approved publication to allow agents; a missing term denies. A tool
declared ``product_scope: contract`` must name one data contract, which needs
at least one governed product and agent access to every product it governs;
the view leaves the owner's email out of an MCP answer. A tool
declared ``product_scope: filtered`` lists products or requests for products: the call runs, and
``filter_listing`` removes every product the same policy denies from the
answer, failing closed on an answer it cannot read. Every other
tool, and every unclassified or malformed call, denies: a missing or unreadable
switch denies (ADR §5). An exception raised here denies the call as well.

A tool declared ``product_scope: derived`` (SPEED-1993, RFC 0013, the Superset
dashboard and chart tools) is let through here: the data products behind its
answer are known only after Superset has been asked, as the user, so the
endpoint settles gate 7 for every dataset behind the answer (``supersets.agent``)
and calls ``settle_derived``. A derived tool's response that was not settled is
replaced by ``AGENT_ACCESS_DENIED`` (``derived_unsettled``), so an endpoint that
forgets the decision refuses and never leaks.
"""

import json
import re

from data_product.agent_access_policy import agent_access_allowed as product_agent_access_allowed
from data_product.agent_access_policy import contract_agent_access_allowed

from .catalogue import (
    PRODUCT_SCOPE_CONTRACT,
    PRODUCT_SCOPE_DERIVED,
    PRODUCT_SCOPE_FILTERED,
    PRODUCT_SCOPE_NONE,
    PRODUCT_SCOPE_PRODUCT,
    product_scope,
    tool_for,
)
from .models import AgentAccessOptIn
from .records import Grant

#: The AI Fabric level that denied -> the gate of ADR §5. ``deployment`` is
#: Core's own answer while MCP_ENABLED or AI Governance is off (gate 1).
FABRIC_GATES = {
    "deployment": "mcp_disabled",
    "feature": "feature_off",
    "organization": "org_not_entitled",
    "team": "team_not_entitled",
    "user": "user_opt_out",
}
#: Gate -> (denial code, message), the same at consent and on a tool call.
FABRIC_DENIALS = {
    "mcp_disabled": ("MCP_DISABLED", "Agent access is switched off for this deployment."),
    "feature_off": ("FEATURE_OFF", "Agent access is switched off on this platform."),
    "org_not_entitled": ("ORG_NOT_ENTITLED", "Your organization is not entitled to agent access."),
    "team_not_entitled": ("TEAM_NOT_ENTITLED", "Your team is not entitled to agent access."),
    "user_opt_out": ("USER_OPT_OUT", "Agent access is switched off for your account."),
}


#: Governance's request-limit codes for an access-only feature (SPEED-1355) -> resolver reason.
CALL_LIMIT_DENIALS = {
    "CALL_RATE_LIMITED": "call_rate_limited",
    "DAILY_CALL_CAP_REACHED": "daily_call_cap_reached",
    "CALL_CONCURRENCY_LIMITED": "call_concurrency_limited",
}


def admission_denial(admission) -> str | None:
    """Gates 1 to 5 and the request limits on a tool call: the reason that refuses
    this admission, or None when Governance admitted it with a lease (SPEED-1355).

    The tool call asks Governance to admit the call rather than only evaluate
    it: the same entitlement chain, always enforced for MCP, plus the person's
    burst rate, daily cap and concurrency. Anything but an admission carrying
    its lease denies; an unknown level denies at the platform.
    """
    if not isinstance(admission, dict):
        return "feature_off"
    if admission.get("admitted") is True and admission.get("lease_id"):
        return None
    code = admission.get("denial_code")
    if code in CALL_LIMIT_DENIALS:
        return CALL_LIMIT_DENIALS[code]
    denied_at = admission.get("denied_at") or ""
    return FABRIC_GATES.get(denied_at, "feature_off") if isinstance(denied_at, str) else "feature_off"


def fabric_denial(access) -> str | None:
    """Gates 1 to 5: the gate that denies this AI Fabric decision, or None when allowed.

    ``access`` is what ``ai_fabric.services.evaluate_feature_access`` returned
    for feature ``mcp``. MCP needs the entitlement itself (``eligible``), not
    only the rollout answer (``launch_allowed``): AI Governance lets every
    configured feature through while its global enforcement flag is off, and
    MCP enforces regardless of that flag (ADR §5, SPEED-1355). Anything that is
    not a literal True on both, or an unknown level, denies. So does a
    contradictory answer that allows on both but still names a denying level.
    """
    if not isinstance(access, dict):
        return "feature_off"
    denied_at = access.get("denied_at") or ""
    if not isinstance(denied_at, str):
        return "feature_off"
    if access.get("launch_allowed") is True and access.get("eligible") is True and not denied_at:
        return None
    return FABRIC_GATES.get(denied_at, "feature_off")


#: Gate 5's opt-in half: (denial code, message) at consent and on a tool call.
OPT_OUT_AT_CONSENT = (
    "USER_OPT_OUT",
    "Agent access is switched off for your account. Switch it on under My AI usage in SpeedyMesh, "
    "then connect the agent again.",
)
OPT_OUT_ON_CALL = (
    "USER_OPT_OUT",
    "Agent access is switched off for your account, or was switched on again after this agent "
    "connected. Switch it on under My AI usage in SpeedyMesh and connect the agent again.",
)


def subject_opted_in(subject: str) -> bool:
    """Gate 5 at consent: whether the user has switched agent access on right now.

    Read from the database on every check, never cached. No row denies.
    """
    return AgentAccessOptIn.objects.filter(subject=subject, enabled=True, enabled_at__isnull=False).exists()


def user_opted_in(grant: Grant) -> bool:
    """Gate 5 on a tool call: whether the grant's user has agent access switched on
    and approved this grant after last switching it on (SPEED-1360).

    Switching off suspends every open grant: the next call is denied with
    ``USER_OPT_OUT``. Switching on again does not revive them, because they
    predate ``enabled_at``; the agent has to go through consent again.
    """
    opt_in = AgentAccessOptIn.objects.filter(subject=grant.user.subject).first()
    return opt_in is not None and opt_in.covers(grant.created_at)


#: The Core paths whose data belongs to one product. Kept narrow on purpose:
#: a product-scoped tool call must name exactly one product; a path outside
#: these prefixes names no product and gate 7 denies it.
_PRODUCT_PATH = re.compile(
    r"^/api/(?:dataproduct|data-product|lineage/dataproduct)/"
    r"(?P<product_id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:/|$)"
)


_CONTRACT_PATH = re.compile(
    r"^/api/datacontract/"
    r"(?P<contract_id>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:/|$)"
)


def contract_id_for_request(request) -> str | None:
    """The data contract a tool call names, or None when the call names no single contract."""
    match = _CONTRACT_PATH.match(request.path_info)
    return match.group("contract_id") if match is not None else None


def product_id_for_request(request) -> str | None:
    """The product a tool call names, or None when the call names no single product."""
    match = _PRODUCT_PATH.match(request.path_info)
    return match.group("product_id") if match is not None else None


def agent_access_allowed(request, grant: Grant) -> bool:
    """Gate 7: whether agents may reach the product this call touches.

    The tool catalogue decides the class of the call, never the path shape:
    a tool declared ``none`` is allowed, a tool declared ``derived`` is allowed (its endpoint settles gate 7 per product), a tool declared ``product`` applies the
    governing contract (SPEED-1357) and every approved Data Space publication's
    agent-access term (SPEED-1362), a tool declared ``contract`` applies that
    policy to every product the contract governs, and anything unclassified is
    denied. A ``product`` or ``contract`` tool whose call names no well-formed
    single product or contract is denied, so a malformed URL can never skip the
    policy.
    """
    tool = tool_for(request.method, request.path_info)
    if tool is None:
        return False
    scope = product_scope(tool)
    if scope in (PRODUCT_SCOPE_NONE, PRODUCT_SCOPE_FILTERED, PRODUCT_SCOPE_DERIVED):
        return True
    if scope == PRODUCT_SCOPE_CONTRACT:
        contract_id = contract_id_for_request(request)
        return contract_id is not None and contract_agent_access_allowed(contract_id)
    if scope != PRODUCT_SCOPE_PRODUCT:
        return False
    product_id = product_id_for_request(request)
    if product_id is None:
        return False
    return product_agent_access_allowed(product_id)


def lists_products(request) -> bool:
    """Whether the call's tool lists products, so its answer must pass ``filter_listing``."""
    tool = tool_for(request.method, request.path_info)
    return tool is not None and product_scope(tool) == PRODUCT_SCOPE_FILTERED


def _listed_product_id(item: object, key: str) -> str | None:
    """The product a listed entry is about: ``id`` of a product, ``resource.id`` of a request."""
    if not isinstance(item, dict):
        return None
    entry = item if key == "resources" else item.get("resource")
    product_id = entry.get("id") if isinstance(entry, dict) else None
    return product_id if isinstance(product_id, str) else None


def filter_listing(body: bytes) -> bytes | None:
    """Gate 7 for a listing: the answer without the products agents may not reach.

    The product list endpoints answer ``{"resources": [{"id": ...}, ...], ...}``
    and the access request list ``{"requests": [{"resource": {"id": ...}}, ...]}``.
    Each entry's product is checked with the same per-call policy as a single
    product (no cache); one without a readable product id is dropped. Returns
    None when the answer has neither list, so the caller refuses it rather than
    pass unfiltered product data.

    The product listing views narrow the queryset before paginating (SPEED-1711
    review), so their totals already exclude denied products. If this last guard
    still removes an item, those counters were computed over products the agent
    may not see: they are dropped rather than leak the hidden count or point at
    pages that filtering left empty.
    """
    try:
        payload = json.loads(body)
    except ValueError:
        return None
    if not isinstance(payload, dict):
        return None
    key = next((k for k in ("resources", "requests") if isinstance(payload.get(k), list)), None)
    if key is None:
        return None
    entries = payload[key]
    allowed = []
    for item in entries:
        product_id = _listed_product_id(item, key)
        if product_id is not None and product_agent_access_allowed(product_id):
            allowed.append(item)
    payload[key] = allowed
    if len(allowed) != len(entries):
        for field in ("total_count", "total_pages", "has_next", "has_previous"):
            payload.pop(field, None)
    return json.dumps(payload).encode()


def settle_derived(request) -> None:
    """The endpoint's statement that it decided gate 7 for every product behind its answer (on this call)."""
    getattr(request, "_request", request).mcp_derived_settled = True


def derived_unsettled(request, status_code: int) -> bool:
    """Whether a derived tool answered a success without settling gate 7. Errors leak nothing and pass."""
    if getattr(request, "mcp_derived_settled", False) or not 200 <= status_code < 300:
        return False
    return is_derived(request.method, request.path_info)


def is_derived(method: str, path: str) -> bool:
    """Whether the catalogue declares the tool of this endpoint ``derived``."""
    tool = tool_for(method, path)
    return tool is not None and product_scope(tool) == PRODUCT_SCOPE_DERIVED
