"""The gates of ADR 2026-10-09 §5 that Core decides for MCP.

Gates 1 to 5 come from the AI Fabric feature ``mcp`` (SPEED-1356):
``fabric_denial`` reads one access decision and names the gate that denied, for
consent (``mcp.facade``) and for every tool call (``mcp.resolver``) alike.
Gate 6 is the unchanged ``keycloak_scopes`` and UMA chain.

Gate 5 has two halves (ADR §5, "entitlement and the user's own opt-in"), and
both end in ``USER_OPT_OUT``: the user's Fabric entitlement, read here by
``fabric_denial`` at the level ``user``, and the personal opt-in of
``user_opted_in``. Two gates, or halves, have no implementation yet:

- the opt-in half of gate 5, "my account and data are reachable by agents"
  (SPEED-1360), denial code ``USER_OPT_OUT``;
- gate 7, agent access in the product's governing data contract (SPEED-1357)
  and the Data Space term (SPEED-1362), denial code ``AGENT_ACCESS_DENIED``.

A missing switch denies (ADR §5), so until those tickets land both functions
answer False and every MCP call is refused with the gate's code. The tickets
replace the bodies; the signatures and the call sites in the resolver stay. An
exception raised here denies the call as well.
"""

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


def user_opted_in(grant: Grant) -> bool:
    """Gate 5: whether the grant's user switched agent access on (SPEED-1360).

    No such setting is stored yet, so nobody has opted in.
    """
    return False


def agent_access_allowed(request, grant: Grant) -> bool:
    """Gate 7: whether agents may reach the data this call touches (SPEED-1357, SPEED-1362).

    The effective rule of SPEED-1357 (governing contract exists, is active and
    says ``allowed``) is not stored yet, so no call is allowed.
    """
    return False
