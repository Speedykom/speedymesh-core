"""Fill a template from the wizard's answers and a saved connection.

Shared by pipeline creation and the wizard's test run, so a test runs exactly
the pipeline Create would save. The login is never written: the file refers to
the connection's run-time variables (${SM_CONN_<key>_...}).
"""

from connection.connectors.dhis2 import PASSWORD_VARIABLE as DHIS2_PASSWORD_VARIABLE
from connection.connectors.dhis2 import USERNAME_VARIABLE as DHIS2_USERNAME_VARIABLE
from connection.services import variable_key, variable_name
from utils.update_hpl_file import (
    update_adhmat_template,
    update_api_template,
    update_fhir_template,
    update_hpl_file_data,
    update_web_file_template,
)

DHIS2_TEMPLATE = "Reading-Data-From-DHIS2.hpl"
DHIS2_TEMPLATES = (DHIS2_TEMPLATE,)
FHIR_TEMPLATE = "Reading-Data-From-FHIR-Server.hpl"
API_TEMPLATE = "Reading-Data-From-API.hpl"
ADHMAT_TEMPLATE = "Reading-Data-From-ADHMAT.hpl"
WEB_FILE_TEMPLATE = "Reading-CSV-From-Web-Address.hpl"

# The connection type each template reads, and the setting holding its address.
CONNECTION_TEMPLATES = {
    **{name: ("dhis2", "base_url") for name in DHIS2_TEMPLATES},
    FHIR_TEMPLATE: ("fhir", "base_url"),
    API_TEMPLATE: ("rest_api", "base_url"),
    ADHMAT_TEMPLATE: ("adhmat", "base_url"),
    WEB_FILE_TEMPLATE: ("web_file", "url"),
}


def fill(template, xml, data, connection, address):
    """``xml`` with the wizard's ``data`` written in, reading through ``connection``.

    ``address`` is the connection's server or file address. Raises ValueError
    when an answer could change the request or the template is not one that
    reads a saved connection.
    """
    key = variable_key(connection.id)
    if template == ADHMAT_TEMPLATE:
        return update_adhmat_template(xml, base_url=address, connection_key=key)
    if template == FHIR_TEMPLATE:
        return update_fhir_template(
            xml,
            data.get("fhirResource"),
            search=data.get("fhirSearch") or "",
            columns=data.get("fhirColumns") or "",
            base_url=address,
            connection_key=key,
        )
    if template == API_TEMPLATE:
        return update_api_template(
            xml,
            path=data.get("apiPath") or "",
            query=data.get("apiQuery") or "",
            rows_path=data.get("apiRowsPath") or "",
            next_path=data.get("apiNextPath") or "",
            columns=data.get("apiColumns") or "",
            base_url=address,
            connection_key=key,
            paging=data.get("apiPaging") or "",
            page_param=data.get("apiPageParam") or "",
            size_param=data.get("apiSizeParam") or "",
            page_size=str(data.get("apiPageSize") or ""),
            page_start=str(data.get("apiPageStart") or ""),
        )
    if template == WEB_FILE_TEMPLATE:
        return update_web_file_template(
            xml,
            address,
            delimiter=data.get("fileDelimiter") or "auto",
            columns=data.get("fileColumns") or "",
            connection_key=key,
        )
    if template in DHIS2_TEMPLATES:
        if not (data.get("dataElements") and data.get("period") and data.get("orgUnitLevel")):
            raise ValueError("Choose the data elements, the period and the org unit level")
        return update_hpl_file_data(
            xml,
            data.get("dataElements"),
            data.get("period"),
            data.get("orgUnitLevel"),
            base_url=address,
            username="${%s}" % variable_name(connection.id, DHIS2_USERNAME_VARIABLE),
            encrypted_password="${%s}" % variable_name(connection.id, DHIS2_PASSWORD_VARIABLE),
        )
    raise ValueError("This template does not read a saved connection")
