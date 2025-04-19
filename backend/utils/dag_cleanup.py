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
        superset_base = os.getenv("SUPERSET_BASE_URL")
        superset_user = os.getenv("SUPERSET_USER")
        superset_pass = os.getenv("SUPERSET_PASS")
        superset_provider = os.getenv("SUPERSET_PROVIDER")

        auth_response = requests.post(
            f"{superset_base}/security/login",
            json={"username": superset_user, "password": superset_pass, "provider": superset_provider}
        )
        auth_response.raise_for_status()
        access_token = auth_response.json()["access_token"]
        headers = {"Authorization": f"Bearer {access_token}"}

        search_url = f"{superset_base}/dataset"
        search_params = {"q": json.dumps({
            "filters": [{"col": "table_name", "opr": "eq", "value": dataset_name}]
        })}

        search_response = requests.get(search_url, headers=headers, params=search_params)
        search_response.raise_for_status()
        datasets = search_response.json().get("result", [])

        if not datasets:
            logger.info(f"No Superset dataset found: {dataset_name}")
            return True

        for dataset in datasets:
            dataset_id = dataset["id"]

            try:
                try:
                    charts_response = requests.get(
                        f"{superset_base}/chart",
                        headers=headers,
                        params={"q": json.dumps({
                            "filters": [
                                {"col": "datasource_id", "opr": "eq", "value": dataset_id},
                                {"col": "datasource_type", "opr": "eq", "value": "druid"}
                            ]
                        })}
                    )
                    charts_response.raise_for_status()
                    charts = charts_response.json().get("result", [])
                except requests.exceptions.HTTPError as e:
                    if e.response.status_code == 404:
                        logger.info(f"No charts endpoint found for dataset {dataset_id}")
                        charts = []
                    else:
                        raise

                if not charts:
                    logger.info(f"No charts found for dataset {dataset_id}")

                for chart in charts:
                    chart_id = chart["id"]

                    try:
                        dashboards_response = requests.get(
                            f"{superset_base}/chart/{chart_id}/dashboards",
                            headers=headers
                        )
                        dashboards_response.raise_for_status()
                        dashboards = dashboards_response.json().get("result", [])
                    except requests.exceptions.HTTPError as e:
                        if e.response.status_code == 404:
                            logger.info(f"No dashboards found for chart {chart_id}")
                            dashboards = []
                        else:
                            raise

                    if not dashboards:
                        logger.debug(f"No dashboards containing chart {chart_id}")

                    for dashboard in dashboards:
                        dashboard_id = dashboard["id"]

                        try:
                            # Dashboard position cleanup
                            dashboard_resp = requests.get(
                                f"{superset_base}/dashboard/{dashboard_id}",
                                headers=headers
                            )
                            if dashboard_resp.ok:
                                dashboard_data = dashboard_resp.json()
                                positions = dashboard_data.get("positions", {})

                                new_positions = {
                                    key: val for key, val in positions.items()
                                    if not (isinstance(val, dict) and
                                        val.get("type") == "CHART" and
                                        val.get("meta", {}).get("chartId") == chart_id)
                                }

                                requests.put(
                                    f"{superset_base}/api/v1/dashboard/{dashboard_id}",
                                    headers=headers,
                                    json={"positions": new_positions}
                                )
                        except Exception as e:
                            logger.warning(f"Failed to clean dashboard {dashboard_id}: {str(e)}")

                    # Chart deletion
                    try:
                        del_response = requests.delete(
                            f"{superset_base}/chart/{chart_id}",
                            headers=headers
                        )
                        del_response.raise_for_status()
                    except Exception as e:
                        logger.warning(f"Failed to delete chart {chart_id}: {str(e)}")
                        cleanup_success = False

            except Exception as dataset_error:
                logger.error(f"Dataset cleanup failed: {str(dataset_error)}")
                cleanup_success = False

            # Dataset deletion
            try:
                del_dataset_response = requests.delete(
                    f"{superset_base}/dataset/{dataset_id}",
                    headers=headers
                )
                del_dataset_response.raise_for_status()
            except Exception as e:
                logger.warning(f"Failed to delete dataset {dataset_id}: {str(e)}")
                cleanup_success = False

        return cleanup_success

    except requests.exceptions.HTTPError as http_err:
        logger.error(f"HTTP error during Superset cleanup: {str(http_err)}")
        return False
    except Exception as e:
        logger.error(f"General error during Superset cleanup: {str(e)}")
        return False
