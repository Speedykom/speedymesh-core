import logging

from django.conf import settings
from drf_yasg import openapi
from drf_yasg.utils import swagger_auto_schema
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from utils.audit_logger import audit_logger
from utils.keycloak_auth import get_keycloak_admin

logger = logging.getLogger(__name__)

BUILTIN_ROLE_NAMES = frozenset({"super_admin", "team_admin", "organization_admin", "standard_user", "uma_protection"})


# Api to create and list all roles
class RoleApiView(APIView):
    keycloak_scopes = {
        "GET": "user:read",
        "PUT": "user:add",
    }

    """_api view to get client roles_
    """

    @swagger_auto_schema(
        operation_summary="List realm roles",
        operation_description="Returns all Keycloak realm roles.",
        tags=["Roles"],
        responses={200: openapi.Response(description="List of realm roles")},
    )
    def get(self, request, *args, **kwargs):
        """
        Endpoint for listing to keycloak client role
        """
        try:
            keycloak_admin = get_keycloak_admin()
            realm_roles = keycloak_admin.get_realm_roles()
            return Response(realm_roles, status=status.HTTP_200_OK)
        except Exception:
            return Response(
                {"errorMessage": "Unable to retrieve the roles"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

    """
    API view to update Keycloak client role
    """

    @swagger_auto_schema(
        operation_summary="Update a realm role",
        operation_description="Updates the name and/or description of the specified Keycloak client role.",
        tags=["Roles"],
        request_body=openapi.Schema(
            type=openapi.TYPE_OBJECT,
            properties={
                "name": openapi.Schema(type=openapi.TYPE_STRING),
                "description": openapi.Schema(type=openapi.TYPE_STRING),
            },
        ),
        responses={
            200: "Role updated",
            500: "Unable to update role",
        },
    )
    def put(self, request, *args, **kwargs):
        """
        Endpoint for updating a Keycloak client role.
        """
        current_user = getattr(request, "current_user", None)
        roles = current_user.get("roles") if isinstance(current_user, dict) else None
        if not isinstance(roles, list) or "super_admin" not in roles:
            return Response({"errorMessage": "Permission denied"}, status=status.HTTP_403_FORBIDDEN)

        names = (kwargs["name"], request.data.get("name"))
        if any(isinstance(n, str) and n.strip().casefold() in BUILTIN_ROLE_NAMES for n in names):
            return Response({"errorMessage": "Built-in roles cannot be updated"}, status=status.HTTP_400_BAD_REQUEST)

        form_data = {
            "name": request.data.get("name", None),
            "description": request.data.get("description", None),
        }

        try:
            keycloak_admin = get_keycloak_admin()
            client_id = keycloak_admin.get_client_id(settings.KEYCLOAK_CONFIG["KEYCLOAK_CLIENT_ID"])

            # The role ID is needed only for audit metadata.
            role_id = None
            try:
                role = keycloak_admin.get_client_role(
                    client_id=client_id,
                    role_name=kwargs["name"],
                )
                role_id = role.get("id") if role else None
            except Exception as error:
                logger.warning(
                    "Could not resolve client role ID for audit metadata; continuing with role update (%s)",
                    type(error).__name__,
                )

            keycloak_admin.update_client_role(
                client_id=client_id,
                role_name=kwargs["name"],
                payload=form_data,
            )

            if role_id:
                try:
                    audit_logger.log_event(
                        event_type="ROLE_UPDATED",
                        resource_type="role",
                        resource_id=role_id,
                        request=request,
                        metadata={
                            "previous_name": kwargs["name"],
                            "name": form_data["name"],
                            "description": form_data["description"],
                        },
                    )
                except Exception as error:
                    logger.warning(
                        "Could not record ROLE_UPDATED audit event (%s)",
                        type(error).__name__,
                    )
            else:
                logger.warning("Skipping ROLE_UPDATED audit event because the client role ID could not be resolved")

            return Response(
                {"message": "Role update was successful"},
                status=status.HTTP_200_OK,
            )
        except Exception:
            return Response(
                {"errorMessage": "Unable to update the role"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
