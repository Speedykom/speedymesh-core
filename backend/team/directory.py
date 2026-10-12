"""The team directory exposed by the team list endpoint."""

_UNSET = object()


def teams_in_organization(admin, organization):
    """Every subgroup below ``organization``, in the order Keycloak returns it."""
    root = admin.get_group(organization["id"])
    teams = []

    def visit(group):
        if "subGroups" in group and group["subGroups"]:
            for subgroup in group["subGroups"]:
                teams.append(subgroup)
                visit(subgroup)

    # Keep the list endpoint's exact pre-extraction semantics, including the
    # provider error text for a missing root and retaining non-dict entries.
    visit(root)
    return teams


def teams_in_user_organization(admin, user_id, user_groups=_UNSET):
    """The caller's organization and every team below it.

    This is the visibility rule used by ``TeamsView.get``: find the caller's
    top-level organization, then walk all of that organization's subgroups.
    A caller without an organization sees no teams.
    """
    if user_groups is _UNSET:
        user_groups = admin.get_user_groups(user_id=user_id)
    organization = next(
        (group for group in user_groups if "path" in group and group["path"].count("/") == 1),
        None,
    )
    if organization is None:
        return None, []
    return organization, teams_in_organization(admin, organization)
