import os
import requests
from requests.auth import HTTPBasicAuth
import json
import logging

logger = logging.getLogger(__name__)

def delete_druid_datasource(datasource_name):
    """Delete Druid datasource"""
    try:
        druid_url = f"{os.getenv("DRUID_URL")}/druid/coordinator/v1/datasources/{datasource_name}"
        response = requests.delete(
            druid_url,
            auth=HTTPBasicAuth("admin", os.getenv("DRUID_ADMIN_PASSWORD"))
        )
        return response.ok
    except Exception as e:
        logger.error(f"Error deleting Druid datasource: {str(e)}")
        return False

def delete_superset_dataset(dataset_name):
    """Delete Superset dataset and related charts/dashboard components"""
    try:
        superset_base = os.getenv("SUPERSET_BASE_URL")
        superset_user = os.getenv("SUPERSET_USER")
        superset_pass = os.getenv("SUPERSET_PASS")

        auth_response = requests.post(
            f"{superset_base}/api/v1/security/login",
            json={"username": superset_user, "password": superset_pass, "provider": "db"}
        )
        auth_response.raise_for_status()
        access_token = auth_response.json()["access_token"]
        headers = {"Authorization": f"Bearer {access_token}"}

        search_url = f"{superset_base}/api/v1/dataset"
        search_params = {"q": json.dumps({
            "filters": [{"col": "table_name", "opr": "eq", "value": dataset_name}]
        })}

        search_response = requests.get(search_url, headers=headers, params=search_params)
        search_response.raise_for_status()
        datasets = search_response.json().get("result", [])

        for dataset in datasets:
            dataset_id = dataset["id"]

            # check all charts using this dataset
            charts_url = f"{superset_base}/api/v1/chart"
            charts_params = {"q": json.dumps({
                "filters": [
                    {"col": "datasource_id", "opr": "eq", "value": dataset_id},
                    {"col": "datasource_type", "opr": "eq", "value": "druid"}
                ]
            })}

            charts_response = requests.get(charts_url, headers=headers, params=charts_params)
            charts_response.raise_for_status()
            charts = charts_response.json().get("result", [])

            for chart in charts:
                chart_id = chart["id"]

                # Remove chart from all dashboards
                dashboards_url = f"{superset_base}/api/v1/chart/{chart_id}/dashboards"
                dashboards_response = requests.get(dashboards_url, headers=headers)

                if dashboards_response.ok:
                    dashboards = dashboards_response.json().get("result", [])
                    for dashboard in dashboards:
                        dashboard_id = dashboard["id"]

                        dashboard_url = f"{superset_base}/api/v1/dashboard/{dashboard_id}"
                        dashboard_resp = requests.get(dashboard_url, headers=headers)

                        if dashboard_resp.ok:
                            dashboard_data = dashboard_resp.json()
                            positions = dashboard_data.get("positions", {})

                            # Filter out positions referencing this chart
                            new_positions = {
                                key: val for key, val in positions.items()
                                if not (isinstance(val, dict) and
                                      val.get("type") == "CHART" and
                                      val.get("meta", {}).get("chartId") == chart_id)
                            }

                            # Update dashboard
                            update_url = f"{superset_base}/api/v1/dashboard/{dashboard_id}"
                            requests.put(
                                update_url,
                                headers=headers,
                                json={"positions": new_positions}
                            )

                # Delete the chart
                delete_chart_url = f"{superset_base}/api/v1/chart/{chart_id}"
                requests.delete(delete_chart_url, headers=headers)

            # delete the dataset
            delete_dataset_url = f"{superset_base}/api/v1/dataset/{dataset_id}"
            requests.delete(delete_dataset_url, headers=headers)

        return True

    except Exception as e:
        logger.error(f"Error cleaning Superset resources: {str(e)}")
        return False
