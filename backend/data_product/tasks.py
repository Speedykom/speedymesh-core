import threading
import logging
from django.db import transaction
from utils.keycloak_auth import get_keycloak_uma, get_team_admins, DataProductScope

def trigger_keycloak_resource_creation(data_product, user_id):
    """
    Once the DataProduct save is committed, fire off a daemon thread
    that creates Keycloak resource for data product.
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
                    "creator": user_id
                }
            }
            resource_set = keycloak_uma.resource_set_create(resource)

        except Exception:
            logging.exception(
                f"[async keycloak setup] failed for DataProduct {data_product.id}"
            )

    # ensure this only runs after the DataProduct save transaction commits
    transaction.on_commit(
        lambda: threading.Thread(target=async_setup, daemon=True).start()
    )


def trigger_notify_users_of_data_product_creation(data_product, current_user, notification_service):

    def async_notify():
        try:
            if data_product.access_type == "public":
                admins = get_team_admins(data_product.team_id)
                for admin in admins:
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
            elif data_product.access_type == "teamonly":
                admins = get_team_admins(data_product.team_id)
                for admin in admins:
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
                "[async notify users] failed"
            )

    # ensure this only runs after the DataProduct save transaction commits
    transaction.on_commit(
        lambda: threading.Thread(target=async_notify, daemon=True).start()
    )
    