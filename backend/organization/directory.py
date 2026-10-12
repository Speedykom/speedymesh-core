"""The organization directory exposed by the organization list endpoint."""


def organizations(admin):
    """All organization groups the configured realm lists.

    This deliberately returns the provider value unchanged: before this
    lookup was extracted, the organization endpoint listed every root group,
    including the Governance Group, and failed when Keycloak returned
    ``None``.
    """
    return admin.get_groups()
