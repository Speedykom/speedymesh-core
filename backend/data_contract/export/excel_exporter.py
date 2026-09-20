"""Excel export for data contracts, using a vendored ODCS template.

`datacontract_cli.export.excel_exporter.export_to_excel_bytes` falls back to
downloading its template from GitHub whenever no `template_path` is given.
That fallback is unusable here: deployments cannot count on outbound
internet, and it would make an external repository a runtime dependency of
a user action. This module always points the library at the copy vendored
under `fixtures/` instead.
"""

import os

from datacontract.export.excel_exporter import export_to_excel_bytes
from open_data_contract_standard.model import OpenDataContractStandard

VENDORED_TEMPLATE_PATH = os.path.join(os.path.dirname(__file__), "fixtures", "odcs-template.xlsx")


def export_data_contract_to_excel(odcs: OpenDataContractStandard) -> bytes:
    """Export an ODCS data contract to Excel bytes using the vendored template."""
    return export_to_excel_bytes(odcs, template_path=VENDORED_TEMPLATE_PATH)
