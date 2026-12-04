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
and the Data Space term (SPEED-1362), denial code ``AGENT_ACCESS_DENIED``, has
no implementation for the other tools yet. A missing switch denies (ADR §5), so
``agent_access_allowed`` answers False for them and the call is refused with
the gate's code. An exception raised here denies the call as well.

The one class implemented here is ``derived`` (SPEED-1993, RFC 0013): the tools
that read Superset dashboards and charts. The data products behind them are
known only after Superset has been asked, as the user, so the resolver lets a
call to a tool declared ``product_scope: derived`` through and the endpoint
settles gate 7 for every dataset behind the answer (``supersets.agent``), then
calls ``settle_derived``. A derived tool's response that was not settled is
replaced by ``AGENT_ACCESS_DENIED`` (``derived_unsettled``), so an endpoint that
forgets the decision refuses and never leaks.
"""

from . import catalogue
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


def is_derived(method: str, path: str) -> bool:
    """Whether the catalogue declares the tool of this endpoint ``derived``."""
    tool = catalogue.tool_for(method, path)
    return tool is not None and catalogue.product_scope(tool) == catalogue.PRODUCT_SCOPE_DERIVED


def settle_derived(request) -> None:
    """The endpoint's statement that it decided gate 7 for every product behind its answer (on this call)."""
    getattr(request, "_request", request).mcp_derived_settled = True


def derived_unsettled(request, status_code: int) -> bool:
    """Whether a derived tool answered a success without settling gate 7. Errors leak nothing and pass."""
    if getattr(request, "mcp_derived_settled", False) or not 200 <= status_code < 300:
        return False
    return is_derived(request.method, request.path_info)


def agent_access_allowed(request, grant: Grant) -> bool:
    """Gate 7 at the resolver: whether agents may reach the data this call touches (SPEED-1357, SPEED-1362).

    The effective rule of SPEED-1357 (governing contract exists, is active and
    says ``allowed``) is not stored yet for the other tools, so no call to them is
    allowed. A ``derived`` tool is let through: its endpoint decides per product.
    """
    return is_derived(request.method, request.path_info)
