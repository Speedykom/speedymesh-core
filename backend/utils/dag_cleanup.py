import os
import requests
from requests.auth import HTTPBasicAuth
import json
import logging

logger = logging.getLogger(__name__)

def delete_druid_datasource(datasource_name):
    """Delete Druid datasource"""
    try:
        druid_url = f"{os.getenv('DRUID_URL')}/druid/coordinator/v1/datasources/{datasource_name}"
        response = requests.delete(
            druid_url,
            auth=HTTPBasicAuth("admin", os.getenv("DRUID_ADMIN_PASSWORD"))
        )

        if response.status_code in (200, 202):
            return True, None
        error_msg = response.json().get('error', response.text)
        if response.status_code == 404:
            return False, f"Datasource not found: {datasource_name}"

        return False, f"Druid API error ({response.status_code}): {error_msg}"

    except requests.exceptions.RequestException as e:
        error_msg = f"Connection error: {str(e)}"
        if e.response is not None:
            error_msg += f" | Response: {e.response.text}"
        return False, error_msg

    except Exception as e:
        return False, f"Unexpected error: {str(e)}"

def delete_superset_dataset(dataset_name):
    """Delete Superset dataset and related charts/dashboard components"""
    try:
        # Keycloak configuration
        keycloak_url = os.getenv("BASE_URL")
        realm = os.getenv("APP_REALM")
        client_id = os.getenv("SUPERSET_KEYCLOAK_CLIENT_ID")
        client_secret = os.getenv("SUPERSET_KEYCLOAK_CLIENT_SECRET")
        superset_base = os.getenv("SUPERSET_BASE_URL")

        token_url = f"{keycloak_url}/realms/{realm}/protocol/openid-connect/token"
        token_data = {
            "client_id": client_id,
            "client_secret": client_secret,
            "grant_type": "client_credentials"
        }

        token_response = requests.post(
            token_url,
            data=token_data,
            headers={"Content-Type": "application/x-www-form-urlencoded"}
        )
        token_response.raise_for_status()
        access_token = token_response.json()["access_token"]

        headers = {
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json"
        }

        # 3. Find dataset
        search_url = f"{superset_base}/api/v1/dataset"
        search_params = {"q": json.dumps({
            "filters": [{"col": "table_name", "opr": "eq", "value": dataset_name}]
        })}

        search_response = requests.get(search_url, headers=headers, params=search_params)
        search_response.raise_for_status()
        datasets = search_response.json().get("result", [])

        if not datasets:
            logger.info(f"No dataset found: {dataset_name}")
            return True

        cleanup_success = True
        for dataset in datasets:
            dataset_id = dataset["id"]

            try:
                # Get dataset dependencies
                relations_url = f"{superset_base}/api/v1/dataset/{dataset_id}/related_objects"
                relations_response = requests.get(relations_url, headers=headers)
                relations_response.raise_for_status()
                relations = relations_response.json()

                # Delete charts
                for chart in relations.get("charts", []):
                    try:
                        requests.delete(
                            f"{superset_base}/api/v1/chart/{chart['id']}",
                            headers=headers
                        ).raise_for_status()
                    except Exception as e:
                        logger.warning(f"Failed to delete chart {chart['id']}: {str(e)}")
                        cleanup_success = False

                try:
                    requests.delete(
                        f"{superset_base}/api/v1/dataset/{dataset_id}",
                        headers=headers
                    ).raise_for_status()
                except Exception as e:
                    logger.warning(f"Failed to delete dataset {dataset_id}: {str(e)}")
                    cleanup_success = False

            except Exception as e:
                logger.error(f"Dataset cleanup failed: {str(e)}")
                cleanup_success = False

        return cleanup_success

    except requests.exceptions.HTTPError as http_err:
        logger.error(f"HTTP error during Superset cleanup: {str(http_err)}")
        return False
    except Exception as e:
        logger.error(f"General error during Superset cleanup: {str(e)}")
        return False
