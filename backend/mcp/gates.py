"""Gates 5 and 7 of ADR 2026-10-09 §5 on a tool call, as fail-closed seams.

The AI Fabric answers gates 2 to 5 for the entitlements (``mcp.resolver``), and
gate 6 is the unchanged ``keycloak_scopes`` and UMA chain. Two gates have no
implementation yet:

- gate 5, the user's own opt-in "my account and data are reachable by agents"
  (SPEED-1360), denial code ``USER_OPT_OUT``;
- gate 7, agent access in the product's governing data contract (SPEED-1357)
  and the Data Space term (SPEED-1362), denial code ``AGENT_ACCESS_DENIED``.

A missing switch denies (ADR §5), so until those tickets land both functions
answer False and every MCP call is refused with the gate's code. The tickets
replace the bodies; the signatures and the call sites in the resolver stay. An
exception raised here denies the call as well.
"""

from .records import Grant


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
