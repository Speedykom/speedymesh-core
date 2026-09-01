"""Registers the ingested ClickHouse table as a Superset dataset."""

import logging

from airflow.models import BaseOperator, Variable
from airflow.utils.context import Context

from superset.superset_client import SupersetClient

task_logger = logging.getLogger("airflow.task")


class SupersetLinkOperator(BaseOperator):
    """Creates or updates the Superset dataset and grants access to it."""

    def __init__(self, owner: str, dataset_name: str, **kwargs):
        super().__init__(task_id="link_dataset_to_superset", **kwargs)
        self.owner = owner
        self.dataset_name = dataset_name

    def execute(self, context: Context):
        client = SupersetClient(base_url=Variable.get("superset_base_url"))
        db_id = self.prepare_db(client)

        superset_user_id = client.get_current_user_id(self.owner)

        dataset_id, explore_url = client.create_or_update_dataset(
            name=self.dataset_name,
            db_name=db_id,
            owner_id=superset_user_id,
        )
        client.grant_dataset_access_to_role(dataset_id)
        self.xcom_push(context, "superset_dataset_id", dataset_id)
        self.xcom_push(context, "superset_dataset_url", explore_url)

    def prepare_db(self, client: SupersetClient) -> int:
        """Ensure the ClickHouse database is registered in Superset."""
        connection_str = (
            f"clickhousedb://{Variable.get('clickhouse_user')}:"
            f"{Variable.get('clickhouse_password')}@"
            f"{Variable.get('clickhouse_host')}:"
            f"{Variable.get('clickhouse_http_port')}/"
            f"{Variable.get('clickhouse_database')}"
        )
        return client.ensure_db_exists(
            Variable.get("speedymesh_db_name"), connection_str
        )
