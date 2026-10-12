"""Add the domain of every data product that has a DAG to the DataHub flow of that DAG, once.

Flows the Airflow plugin published before the backend started adding
domains to them carry none; this walks every product and adds it through
the same ``emit_flow`` the metadata hook runs. Idempotent: a second run
writes the same aspect again. A GMS failure stops the run with one line
and no counts, since a count of the writes before the failure would read
as work done.
"""

from typing import Any

from django.core.management.base import BaseCommand, CommandError

from data_lineage.datahub_client import DataHubAuthError, DataHubError
from data_product.models import DataProduct
from datahub.emitters import FLOW_NO_PIPELINE, FLOW_UNPUBLISHED, FLOW_WRITTEN, emit_flow
from datahub.gms import GmsWriter
from datahub.identity_sync import GMS_NOT_CONFIGURED

GMS_REJECTED = "GMS rejected the backend credentials"
GMS_UNAVAILABLE = "GMS unreachable or answering an error"


def reason(exc: DataHubError) -> str:
    """Fixed text per failure class: nothing an upstream answer carries reaches the command's line."""
    return GMS_REJECTED if isinstance(exc, DataHubAuthError) else GMS_UNAVAILABLE


class Command(BaseCommand):
    help = "Add each data product's domain to the DataHub flow of its Airflow DAG, once."

    def handle(self, *args: Any, **options: Any) -> None:
        writer = GmsWriter()
        if not writer.is_configured:
            raise CommandError(f"flow backfill failed: {GMS_NOT_CONFIGURED}")
        counts = {FLOW_WRITTEN: 0, FLOW_UNPUBLISHED: 0, FLOW_NO_PIPELINE: 0}
        for product in DataProduct.objects.order_by("name"):
            try:
                counts[emit_flow(writer, product)] += 1
            except DataHubError as exc:
                raise CommandError(f"flow backfill failed at data product {product.id}: {reason(exc)}") from exc
        self.stdout.write(
            f"flow backfill ok: {counts[FLOW_WRITTEN]} flows got their domain, "
            f"{counts[FLOW_UNPUBLISHED]} flows not published by Airflow yet, "
            f"{counts[FLOW_NO_PIPELINE]} products without a pipeline"
        )
