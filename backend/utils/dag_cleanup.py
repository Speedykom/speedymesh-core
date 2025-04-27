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

        search_url = f"{superset_base}/dataset"
        search_params = {
            "q": json.dumps({
                "filters": [{
                    "col": "table_name",
                    "opr": "eq",
                    "value": dataset_name
                }]
            })
        }

        search_response = requests.get(search_url, headers=headers, params=search_params)

        if search_response.status_code != 200:
            log.error("Dataset search failed")
            return False

        try:
            search_data = search_response.json()
        except json.JSONDecodeError:
            log.error("Failed to parse search response as JSON")
            return False

        if 'result' not in search_data:
            log.error("Missing 'result' key in search response")
            return False

        datasets = search_data.get('result', [])

        if not datasets:
            log.info("No datasets found for '%s'", dataset_name)
            return True

        cleanup_success = True
        for dataset in datasets:
            if 'id' not in dataset:
                log.error("Dataset missing ID: %s", dataset)
                cleanup_success = False
                continue

            dataset_id = dataset["id"]

            try:
                relations_url = f"{superset_base}/dataset/{dataset_id}/related_objects"
                relations_response = requests.get(relations_url, headers=headers)

                if relations_response.status_code == 200:
                    try:
                        relations = relations_response.json()
                        charts = relations.get('charts', [])
                        if isinstance(charts, dict):
                            charts = charts.get('result', [])

                        for chart in charts:
                            try:
                                if isinstance(chart, dict):
                                    chart_id = str(chart.get('id', ''))
                                elif isinstance(chart, (int, str)):
                                    chart_id = str(chart)
                                else:
                                    log.warning("Unexpected chart format: %s", type(chart))
                                    continue

                                if not chart_id.isdigit():
                                    log.error("Invalid chart ID: %s", chart_id)
                                    continue

                                chart_url = f"{superset_base}/chart/{chart_id}"

                                chart_response = requests.delete(chart_url, headers=headers)
                                if chart_response.status_code not in (200, 404):
                                    cleanup_success = False

                            except Exception as e:
                                log.error("Chart deletion error", exc_info=True)
                                cleanup_success = False

                    except json.JSONDecodeError:
                        log.error("Failed to parse relations response as JSON")
                        cleanup_success = False

                delete_url = f"{superset_base}/dataset/{dataset_id}"

                delete_response = requests.delete(delete_url, headers=headers)

                if delete_response.status_code not in (200, 404):
                    log.error("Dataset deletion failed")
                    cleanup_success = False

            except requests.exceptions.RequestException as e:
                log.error("Request failed", exc_info=True)
                cleanup_success = False

        return cleanup_success

    except KeycloakPostError as e:
        log.error("Authorization failed", exc_info=True)
        return False
    except Exception as e:
        log.error("Unexpected error", exc_info=True)
        return False
