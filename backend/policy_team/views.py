"""
Policy Team Management API Views

This module provides API endpoints for managing the Policy Team (Governance Group)
and viewing its membership.
"""

import logging

from django.db import transaction
from django.http import JsonResponse
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework.views import APIView

from utils.audit_logger import AuditWriteError, audit_logger
from utils.keycloak_auth import get_keycloak_admin, retrieve_current_user_id
from utils.policy_team_manager import ATTEMPTED, REMOVED, UNKNOWN, PolicyTeamManager, auto_assign_existing_admins

logger = logging.getLogger(__name__)


class PolicyTeamView(APIView):
    """
    API endpoint for policy team operations
    """

    keycloak_scopes = {"GET": "user:read", "POST": "user:update"}

    @swagger_auto_schema(
        operation_summary="Get policy team information",
        operation_description="Returns the policy team group and all its members with their roles. Requires super_admin.",
        tags=["Policy Team"],
        responses={
            200: openapi.Response(description="Policy team and members"),
            401: "Not authenticated",
            403: "Forbidden — super admin only",
            500: "Internal server error",
        },
    )
    def get(self, request):
        """
        Get policy team information and members
        """
        try:
            current_user_id = retrieve_current_user_id(request)
            if not current_user_id:
                return JsonResponse({"error": "User not authenticated"}, status=401)

            # Check if current user is a super admin
            keycloak_admin = get_keycloak_admin()
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            is_super_admin = any(role["name"] == "super_admin" for role in current_user_roles)

            if not is_super_admin:
                return JsonResponse({"error": "Only super admins can view policy team details"}, status=403)

            manager = PolicyTeamManager()

            # Get policy team information
            policy_team = manager._find_policy_team()
            if not policy_team:
                return JsonResponse({"policy_team": None, "members": [], "message": "Policy team not yet created"})

            # Get members with their roles
            members = manager.get_policy_team_members()
            members_with_roles = []

            for member in members:
                try:
                    user_roles = keycloak_admin.get_realm_roles_of_user(member["id"])
                    admin_roles = [
                        role["name"] for role in user_roles if role["name"] in ["super_admin", "organization_admin"]
                    ]

                    member_info = {
                        "id": member["id"],
                        "username": member.get("username", ""),
                        "firstName": member.get("firstName", ""),
                        "lastName": member.get("lastName", ""),
                        "email": member.get("email", ""),
                        "admin_roles": admin_roles,
                    }
                    members_with_roles.append(member_info)
                except Exception as e:
                    logger.error(f"Error getting roles for member {member['id']}: {e}")
                    continue

            return JsonResponse(
                {
                    "policy_team": {
                        "id": policy_team["id"],
                        "name": policy_team["name"],
                        "path": policy_team.get("path", ""),
                        "attributes": policy_team.get("attributes", {}),
                    },
                    "members": members_with_roles,
                    "total_members": len(members_with_roles),
                }
            )

        except Exception as e:
            logger.error(f"Error in PolicyTeamView GET: {e}")
            return JsonResponse({"error": f"Internal server error: {str(e)}"}, status=500)


class PolicyTeamMigrationView(APIView):
    """
    API endpoint for migrating existing admins to policy team
    """

    keycloak_scopes = {"POST": "user:update"}

    @swagger_auto_schema(
        operation_summary="Migrate existing admins to policy team",
        operation_description="Adds all existing super admins and organization admins to the policy team group. Requires super_admin.",
        tags=["Policy Team"],
        responses={
            200: openapi.Response(description="Migration results"),
            401: "Not authenticated",
            403: "Forbidden — super admin only",
            500: "Migration failed",
        },
    )
    def post(self, request):
        """
        Migrate all existing super admins and organization admins to policy team
        """
        try:
            current_user_id = retrieve_current_user_id(request)
            if not current_user_id:
                return JsonResponse({"error": "User not authenticated"}, status=401)

            # Check if current user is a super admin
            keycloak_admin = get_keycloak_admin()
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            is_super_admin = any(role["name"] == "super_admin" for role in current_user_roles)

            if not is_super_admin:
                return JsonResponse({"error": "Only super admins can run migration"}, status=403)

            # Run the migration
            results = auto_assign_existing_admins()

            return JsonResponse({"message": "Migration completed successfully", "results": results})

        except Exception as e:
            logger.error(f"Error in PolicyTeamMigrationView POST: {e}")
            return JsonResponse({"error": f"Migration failed: {str(e)}"}, status=500)


class PolicyTeamMemberView(APIView):
    """
    API endpoint for individual policy team member operations
    """

    keycloak_scopes = {"DELETE": "user:update"}

    @swagger_auto_schema(
        operation_summary="Remove a user from the policy team",
        operation_description="Removes a user from the policy team group. The user must no longer hold admin privileges. Requires super_admin.",
        tags=["Policy Team"],
        responses={
            200: "User removed from policy team",
            400: "User still has admin privileges",
            401: "Not authenticated",
            403: "Forbidden",
            500: "Internal server error",
        },
    )
    def delete(self, request, user_id):
        """
        Remove a user from policy team (protected operation)
        """
        try:
            current_user_id = retrieve_current_user_id(request)
            if not current_user_id:
                return JsonResponse({"error": "User not authenticated"}, status=401)

            # Check if current user is a super admin
            keycloak_admin = get_keycloak_admin()
            current_user_roles = keycloak_admin.get_realm_roles_of_user(current_user_id)
            is_super_admin = any(role["name"] == "super_admin" for role in current_user_roles)

            if not is_super_admin:
                return JsonResponse({"error": "Only super admins can remove policy team members"}, status=403)

            # Check if user still has admin privileges
            manager = PolicyTeamManager()
            if manager._is_user_admin(user_id):
                return JsonResponse(
                    {
                        "error": "Cannot remove user from policy team - user still has admin privileges (super_admin or organization_admin)"
                    },
                    status=400,
                )

            target = {"target_user_id": str(user_id)}
            with transaction.atomic():
                attempt = audit_logger.write_event(
                    event_type="POLICY_TEAM_MEMBER_REMOVED",
                    resource_type="user",
                    resource_id=user_id,
                    request=request,
                    metadata={**target, "outcome": ATTEMPTED},
                )

            outcome = manager.remove_user_from_policy_team(user_id, force=False)

            try:
                audit_logger.write_event(
                    event_type="POLICY_TEAM_MEMBER_REMOVED",
                    resource_type="user",
                    resource_id=user_id,
                    request=request,
                    metadata={**target, "outcome": outcome, "attempt_id": str(attempt.id)},
                )
            except AuditWriteError:
                pass

            if outcome == REMOVED:
                return JsonResponse({"message": "User removed from policy team successfully"})
            if outcome == UNKNOWN:
                return JsonResponse({"error": "Removal from the policy team could not be confirmed"}, status=500)
            return JsonResponse({"error": "Failed to remove user from policy team"}, status=500)

        except Exception as e:
            logger.error(f"Error in PolicyTeamMemberView DELETE: {e}")
            return JsonResponse({"error": f"Internal server error: {str(e)}"}, status=500)
