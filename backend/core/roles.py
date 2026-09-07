from enum import Enum


class UserRole(Enum):
    SUPER_ADMIN = "super_admin"
    ORGANIZATION_ADMIN = "organization_admin"
    TEAM_ADMIN = "team_admin"
    STANDARD_USER = "standard_user"
