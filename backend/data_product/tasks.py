import threading
import logging
from django.db import transaction
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_openid, get_keycloak_uma, get_team_admins, assign_role_to_user, assign_role_to_team, DataProductScope

def trigger_keycloak_role_setup(data_product, current_user, notification_service):
    """
    Once the DataProduct save is committed, fire off a daemon thread
    that creates Keycloak roles exactly as in `views.create()`,
    wires composites, assigns to users/teams, and sends notifications.
    """
    def async_setup():
        try:

            keycloak_uma = get_keycloak_uma()
            resource = {
                "_id": str(data_product.id),
                "name": f"dp_{data_product.id}",
                "displayName": data_product.name,
                "type": "data_product",
                #"owner": current_user["id"],
                "scopes": [{"name": scope.value} for scope in DataProductScope],
                "attributes": {
                    "team_id": data_product.team_id,
                    "access_type": data_product.access_type,
                    "creator": current_user["id"]
                }
            }
            resource_set = keycloak_uma.resource_set_create(resource)

            keycloak_admin = get_keycloak_admin()

            dp_owner_role = {
                "name": f"{data_product.id}_owner",
                "description": f"With this role, the user can have full access to : {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_owner_role)
            dp_owner_role = keycloak_admin.get_realm_role(dp_owner_role["name"])

            dp_viewer_role = {
                "name": f"{data_product.id}_viewer",
                "description": f"With this role, the user can view the data product: {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_viewer_role)
            dp_viewer_role = keycloak_admin.get_realm_role(dp_viewer_role["name"])

            dp_editor_role = {
                "name": f"{data_product.id}_editor",
                "description": f"With this role, the user can edit the data product: {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_editor_role)
            dp_editor_role = keycloak_admin.get_realm_role(dp_editor_role["name"])

            dp_consumer_role = {
                "name": f"{data_product.id}_consumer",
                "description": f"With this role, the user can consume the data product: {data_product.name}"
            }
            keycloak_admin.create_realm_role(dp_consumer_role)
            dp_consumer_role = keycloak_admin.get_realm_role(dp_consumer_role["name"])

            keycloak_admin.add_composite_realm_roles_to_role(
                dp_owner_role["name"],
                [dp_editor_role, dp_consumer_role, dp_viewer_role]
            )

            keycloak_admin.add_composite_realm_roles_to_role(
                dp_editor_role["name"],
                [dp_consumer_role, dp_viewer_role]
            )

            keycloak_admin.add_composite_realm_roles_to_role(
                dp_consumer_role["name"],
                [dp_viewer_role]
            )

            assign_role_to_user(
                user_id=current_user["id"],
                role_name=dp_owner_role["name"]
            )

            if data_product.access_type == "public":
                admins = get_team_admins(data_product.team_id)
                for admin in admins:
                    assign_role_to_user(admin["id"], dp_owner_role["name"])
                    if admin["id"] != current_user["id"]:
                        notification_service.notify_user_sync(
                            user_id=admin["id"],
                            message=(
                                f"New data product '{data_product.name}' "
                                f"has been created in your team by "
                                f"{current_user.get('username','Unknown')}"
                            ),
                            title="New Data Product",
                            notification_type="DataProductChanged"
                        )
                assign_role_to_team(
                    team_id=data_product.team_id,
                    role_name=dp_editor_role["name"]
                )
                keycloak_admin.add_composite_realm_roles_to_role(
                    "public_dataproducts",
                    [dp_viewer_role]
                )

            elif data_product.access_type == "teamonly":
                admins = get_team_admins(data_product.team_id)
                for admin in admins:
                    assign_role_to_user(admin["id"], dp_owner_role["name"])
                    if admin["id"] != current_user["id"]:
                        notification_service.notify_user_sync(
                            user_id=admin["id"],
                            message=(
                                f"New data product '{data_product.name}' "
                                f"has been created in your team by "
                                f"{current_user.get('username','Unknown')}"
                            ),
                            title="New Data Product",
                            notification_type="DataProductChanged"
                        )
                assign_role_to_team(
                    team_id=data_product.team_id,
                    role_name=dp_editor_role["name"]
                )

            notification_service.notify_user_sync(
                user_id=current_user["id"],
                message=(
                    f"You have successfully created the data product: "
                    f"{data_product.name}"
                ),
                title="Data Product Created",
                notification_type="SUCCESS"
            )

        except Exception:
            logging.exception(
                f"[async keycloak setup] failed for DataProduct {data_product.id}"
            )

    # ensure this only runs after the DataProduct save transaction commits
    transaction.on_commit(
        lambda: threading.Thread(target=async_setup, daemon=True).start()
    )
