import os
import requests
from requests.auth import HTTPBasicAuth
import json
import logging
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework import status
from core.keycloak_impersonation import get_auth_token
from keycloak import KeycloakPostError


log = logging.getLogger("SupersetAPI")

class SupersetAPI(APIView):
    def authorize(self, headers):
        token = get_auth_token()
        headers['Authorization'] = f"Bearer {token['access_token']}"
        log.debug("Added authorization header to Superset request")
        return headers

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
        superset_api = SupersetAPI()
        headers = superset_api.authorize({"Content-Type": "application/json"})
        superset_base = os.getenv("SUPERSET_BASE_URL")

        # Find dataset
        search_url = f"{superset_base}/api/v1/dataset"
        search_params = {"q": json.dumps({
            "filters": [{"col": "table_name", "opr": "eq", "value": dataset_name}]
        })}

        search_response = requests.get(search_url, headers=headers, params=search_params)
        if search_response.status_code != 200:
            log.error("Dataset search failed: %s", search_response.text)
            return False

        datasets = search_response.json().get("result", [])
        if not datasets:
            log.info("No datasets found for '%s'", dataset_name)
            return True

        cleanup_success = True
        for dataset in datasets:
            dataset_id = dataset["id"]

            try:
                relations_url = f"{superset_base}/api/v1/dataset/{dataset_id}/related_objects"
                relations_response = requests.get(relations_url, headers=headers)

                if relations_response.status_code == 200:
                    relations = relations_response.json()
                    charts = relations.get("charts", [])

                    for chart in charts:
                        try:
                            # Extract chart ID from different possible formats
                            if isinstance(chart, dict):
                                chart_id = str(chart.get('id', ''))
                            elif isinstance(chart, (int, str)):
                                chart_id = str(chart)
                            else:
                                log.warning("Unexpected chart format: %s", type(chart))
                                continue

                            # Validate ID format before deletion
                            if not chart_id.isdigit():
                                log.error("Invalid chart ID format: %s", chart_id)
                                continue

                            chart_url = f"{superset_base}/api/v1/chart/{chart_id}"
                            chart_response = requests.delete(chart_url, headers=headers)

                            if chart_response.status_code != 200:
                                log.warning("Failed to delete chart %s: %s", chart_id, chart_response.text)
                                cleanup_success = False

                        except Exception as e:
                            log.error("Chart deletion error: %s", str(e))
                            cleanup_success = False

                # Delete dataset
                delete_response = requests.delete(
                    f"{superset_base}/api/v1/dataset/{dataset_id}",
                    headers=headers
                )
                if delete_response.status_code != 200:
                    log.error("Dataset deletion failed: %s", delete_response.text)
                    cleanup_success = False

            except requests.exceptions.RequestException as e:
                log.error("Request failed during cleanup: %s", str(e))
                cleanup_success = False

        return cleanup_success

    except KeycloakPostError as e:
        log.error("Authorization failed: %s", str(e))
        return False
    except requests.exceptions.RequestException as e:
        log.error("Network error during cleanup: %s", str(e))
        return False
    except Exception as e:
        log.exception("Unexpected error during Superset cleanup")
        return False
