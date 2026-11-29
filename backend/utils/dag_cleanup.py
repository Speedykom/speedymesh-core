import json
import logging
import os

import requests
from django.conf import settings
from keycloak import KeycloakPostError
from rest_framework.views import APIView

from core.keycloak_impersonation import get_auth_token, release_auth_token
from utils.consumer_roles import consumer_role_name

log = logging.getLogger("SupersetAPI")


class SupersetAPI(APIView):
    def authorize(self, headers, subject, expected_sub):
        """Adds a token for `subject`, which must carry `expected_sub`; returns the exchanged tokens to release."""
        tokens = get_auth_token(subject, expected_sub=expected_sub)
        headers["Authorization"] = f"Bearer {tokens['access_token']}"
        log.debug("Added authorization header to Superset request")
        return tokens


logger = logging.getLogger(__name__)


def _delete_consumer_role(dataset_name, headers, superset_base):
    """Remove the {dataset}_consumer Superset role left behind once its
    dataset is gone. Without this, every product deletion —
    including interrupted pipeline runs — leaked an orphaned role."""
    role_name = consumer_role_name(dataset_name)
    try:
        search_url = f"{superset_base}/security/roles/"
        search_params = {"q": json.dumps({"filters": [{"col": "name", "opr": "eq", "value": role_name}]})}
        search_response = requests.get(
            search_url, headers=headers, params=search_params, timeout=settings.OUTBOUND_HTTP_TIMEOUT
        )
        if search_response.status_code != 200:
            log.error("Consumer role search failed for '%s'", role_name)
            return False

        roles = search_response.json().get("result", [])
        success = True
        for role in roles:
            role_id = role.get("id")
            if role_id is None:
                continue
            delete_response = requests.delete(
                f"{superset_base}/security/roles/{role_id}", headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT
            )
            if delete_response.status_code not in (200, 404):
                log.error("Consumer role deletion failed for '%s'", role_name)
                success = False
        return success
    except (requests.exceptions.RequestException, json.JSONDecodeError):
        log.error("Consumer role deletion request failed", exc_info=True)
        return False


def delete_superset_dataset(dataset_name, subject, expected_sub):
    """Delete Superset dataset and related charts/dashboard/role components, acting as `subject`"""
    tokens = None
    try:
        headers = {"Content-Type": "application/json"}
        tokens = SupersetAPI().authorize(headers, subject, expected_sub)
        superset_base = os.getenv("SUPERSET_BASE_URL")

        search_url = f"{superset_base}/dataset"
        search_params = {"q": json.dumps({"filters": [{"col": "table_name", "opr": "eq", "value": dataset_name}]})}

        search_response = requests.get(
            search_url, headers=headers, params=search_params, timeout=settings.OUTBOUND_HTTP_TIMEOUT
        )

        if search_response.status_code != 200:
            log.error("Dataset search failed")
            return False

        try:
            search_data = search_response.json()
        except json.JSONDecodeError:
            log.error("Failed to parse search response as JSON")
            return False

        if "result" not in search_data:
            log.error("Missing 'result' key in search response")
            return False

        datasets = search_data.get("result", [])

        if not datasets:
            log.info("No datasets found for '%s'", dataset_name)
            return _delete_consumer_role(dataset_name, headers, superset_base)

        cleanup_success = True
        for dataset in datasets:
            if "id" not in dataset:
                log.error("Dataset missing ID: %s", dataset)
                cleanup_success = False
                continue

            dataset_id = dataset["id"]

            try:
                relations_url = f"{superset_base}/dataset/{dataset_id}/related_objects"
                relations_response = requests.get(
                    relations_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT
                )

                if relations_response.status_code == 200:
                    try:
                        relations = relations_response.json()
                        charts = relations.get("charts", [])
                        if isinstance(charts, dict):
                            charts = charts.get("result", [])

                        for chart in charts:
                            try:
                                if isinstance(chart, dict):
                                    chart_id = str(chart.get("id", ""))
                                elif isinstance(chart, (int, str)):
                                    chart_id = str(chart)
                                else:
                                    log.warning("Unexpected chart format: %s", type(chart))
                                    continue

                                if not chart_id.isdigit():
                                    log.error("Invalid chart ID: %s", chart_id)
                                    continue

                                chart_url = f"{superset_base}/chart/{chart_id}"

                                chart_response = requests.delete(
                                    chart_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT
                                )
                                if chart_response.status_code not in (200, 404):
                                    cleanup_success = False

                            except Exception:
                                log.error("Chart deletion error", exc_info=True)
                                cleanup_success = False

                    except json.JSONDecodeError:
                        log.error("Failed to parse relations response as JSON")
                        cleanup_success = False

                delete_url = f"{superset_base}/dataset/{dataset_id}"

                delete_response = requests.delete(delete_url, headers=headers, timeout=settings.OUTBOUND_HTTP_TIMEOUT)

                if delete_response.status_code not in (200, 404):
                    log.error("Dataset deletion failed")
                    cleanup_success = False

            except requests.exceptions.RequestException:
                log.error("Request failed", exc_info=True)
                cleanup_success = False

        # role_name derives only from dataset_name (the search filter above),
        # so every matched dataset shares the same {dataset_name}_consumer
        # role — remove it once, after all of them are gone.
        if not _delete_consumer_role(dataset_name, headers, superset_base):
            cleanup_success = False

        return cleanup_success

    except KeycloakPostError:
        log.error("Authorization failed", exc_info=True)
        return False
    except Exception:
        log.error("Unexpected error", exc_info=True)
        return False
    finally:
        release_auth_token(tokens)
