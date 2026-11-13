"""Shared Keycloak group-membership resolution for org/team-scoped views.

Moved out of backend/dashboard/views.py (SPEED-1211) so audit_log's
role-scoped queries and dashboard's Recent Activity feeds resolve
membership the same way instead of two independent implementations
drifting apart.
"""


def resolve_org_context(keycloak_admin, user_id):
    """
    Returns (org_id, teams, member_ids, active_member_ids) for the user's organisation.
    teams: list of full team group dicts (includes attributes for team_admin check).
    member_ids: set of str user IDs for everyone in the org (org-level members +
                all team members), used to scope org-wide queries.
    active_member_ids: subset of member_ids for enabled users only.
    Returns (None, [], set(), set()) when the user has no org group.
    """
    user_groups = keycloak_admin.get_user_groups(user_id)
    org_stub = next(
        (g for g in user_groups if g.get("path", "").count("/") == 1),
        None,
    )
    if not org_stub:
        return None, [], set(), set()

    org_id = org_stub["id"]
    full_org = keycloak_admin.get_group(org_id)
    team_stubs = full_org.get("subGroups", [])

    member_ids = set()
    active_member_ids = set()

    def _track(m):
        member_id = str(m["id"])
        member_ids.add(member_id)
        if m.get("enabled", False):
            active_member_ids.add(member_id)

    for m in keycloak_admin.get_group_members(org_id):
        _track(m)

    teams = []
    for stub in team_stubs:
        full_team = keycloak_admin.get_group(stub["id"])
        teams.append(full_team)
        for m in keycloak_admin.get_group_members(stub["id"]):
            _track(m)

    return org_id, teams, member_ids, active_member_ids


def resolve_team_context(keycloak_admin, user_id):
    """
    Returns (team_id, member_ids, active_member_ids) for the team admin's team.
    Returns (None, set(), set()) when the user has no team group.
    """
    user_groups = keycloak_admin.get_user_groups(user_id)
    team_stub = next((g for g in user_groups if g.get("path", "").count("/") > 1), None)
    if not team_stub:
        return None, set(), set()
    team_id = team_stub["id"]
    member_ids = set()
    active_member_ids = set()
    for m in keycloak_admin.get_group_members(team_id):
        member_id = str(m["id"])
        member_ids.add(member_id)
        if m.get("enabled", False):
            active_member_ids.add(member_id)
    member_ids.add(str(user_id))
    active_member_ids.add(str(user_id))
    return team_id, member_ids, active_member_ids
