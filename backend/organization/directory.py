"""The organization directory exposed by the organization list endpoint."""


def organizations(admin, with_attributes=False):
    """All organization groups the configured realm lists.

    This deliberately returns the provider value unchanged: before this
    lookup was extracted, the organization endpoint listed every root group,
    including the Governance Group, and failed when Keycloak returned
    ``None``.

    Keycloak leaves group attributes out of a list unless asked for the full
    representation. ``with_attributes`` asks for it in the same paged call,
    so the list can read each organization's recorded admin without one more
    request per row (SPEED-2086).
    """
    if with_attributes:
        return admin.get_groups({"briefRepresentation": False})
    return admin.get_groups()
