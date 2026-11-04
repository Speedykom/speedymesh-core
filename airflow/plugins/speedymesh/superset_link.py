"""Registers the ingested ClickHouse table as a Superset dataset."""

import logging

from airflow.sdk import BaseOperator, Context, Variable

from superset.superset_client import SupersetClient

task_logger = logging.getLogger("airflow.task")


class SupersetLinkOperator(BaseOperator):
    """Creates or updates the Superset dataset and grants access to it."""

    def __init__(self, owner: str, dataset_name: str, owner_email: str = None, **kwargs):
        super().__init__(task_id="link_dataset_to_superset", **kwargs)
        self.owner = owner
        self.owner_email = owner_email
        self.dataset_name = dataset_name

    def execute(self, context: Context):
        client = SupersetClient(base_url=Variable.get("superset_base_url"))
        db_id = self.prepare_db(client)

        # Provisions the owner as a Superset user when they have never
        # logged into Superset themselves, instead of falling back to the
        # admin user as the dataset owner (SPEED-651).
        superset_user_id = client.ensure_user_id(self.owner, self.owner_email)

        dataset_id, explore_url = client.create_or_update_dataset(
            name=self.dataset_name,
            db_name=db_id,
            owner_id=superset_user_id,
        )
        client.grant_dataset_access_to_role(dataset_id, owner_id=superset_user_id)
        try:
            client.invalidate_dataset_cache(dataset_id)
        except Exception as error:
            task_logger.warning(
                "Superset dataset %s keeps its cached chart results until they expire: %s",
                dataset_id,
                error,
            )
        context["ti"].xcom_push(key="superset_dataset_id", value=dataset_id)
        context["ti"].xcom_push(key="superset_dataset_url", value=explore_url)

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
