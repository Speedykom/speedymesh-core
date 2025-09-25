import threading
import logging
from django.db import transaction
from utils.keycloak_auth import get_keycloak_admin, get_keycloak_uma, get_team_admins, assign_role_to_user, assign_role_to_team, DataProductScope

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

        except Exception:
            logging.exception(
                f"[async keycloak setup] failed for DataProduct {data_product.id}"
            )

    # ensure this only runs after the DataProduct save transaction commits
    transaction.on_commit(
        lambda: threading.Thread(target=async_setup, daemon=True).start()
    )
