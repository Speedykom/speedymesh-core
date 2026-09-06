import logging
import xml.etree.ElementTree as ET

logger = logging.getLogger(__name__)


def update_hpl_file_password(xml_content, encryptedPassword):
    root = ET.fromstring(xml_content)
    for transform in root.findall("transform"):
        passwordElement = transform.find("httpPassword")
        if passwordElement is not None:
            passwordElement.text = encryptedPassword
    return ET.tostring(root, encoding="unicode")


# The endpoint the template calls. Everything before it is the server, and that
# is what gets replaced with the one the caller chose.
ANALYTICS_ENDPOINT = "api/analytics.json"


def dhis2_api_root(base_url: str) -> str:
    """The server root an ``api/...`` endpoint is joined onto.

    The field asks for a domain, but our own documentation and DHIS2's both show
    examples ending in ``/api/``, and that is what people paste. Joined naively
    that produces ``/api/api/...`` and DHIS2 answers 404 (SPEED-1050).
    """
    root = base_url if base_url.endswith("/") else base_url + "/"
    if root.endswith("/api/"):
        root = root[: -len("api/")]
    return root


def update_hpl_file_data(xml_content, dataElements, period, orgUnitLevel, base_url=None, username=None):
    """Write the wizard's answers into a copy of the DHIS2 template.

    The three parameters were always written. The server and the user were not:
    they stayed at whatever the template carried, which is a playground instance
    pinned to a DHIS2 version that no longer exists, so every pipeline created
    through the wizard read from a host answering 404 and produced one empty row
    (SPEED-1056). The wizard has always sent both; they were simply dropped.
    """
    root = ET.fromstring(xml_content)
    dataElements_str = ";".join(dataElements)
    found = False
    for transform in root.findall("transform"):
        if found:
            break
        data = transform.find("data")
        if data is not None:
            for line in data.findall("line"):
                item = line.find("item")
                if item is not None and item.text:
                    logger.debug("Updating HPL data source item")
                    if all(sub in item.text for sub in ["dx", "pe", "ou:LEVEL-"]):
                        updated_url = (
                            item.text.replace("<data_elements_id>", dataElements_str)
                            .replace("<period_type>", period)
                            .replace("<orgUnitLevel>", orgUnitLevel)
                        )
                        if base_url:
                            endpoint_at = updated_url.find(ANALYTICS_ENDPOINT)
                            if endpoint_at == -1:
                                raise ValueError(
                                    "The DHIS2 template does not call %s, so its server "
                                    "cannot be replaced" % ANALYTICS_ENDPOINT
                                )
                            updated_url = dhis2_api_root(base_url) + updated_url[endpoint_at:]
                        item.text = updated_url
                        logger.debug("Updated HPL data source item")
                        found = True
                        break
    if not found:
        raise ValueError("The DHIS2 template carries no analytics request to configure")

    if username:
        for transform in root.findall("transform"):
            login = transform.find("httpLogin")
            if login is not None:
                login.text = username

    return ET.tostring(root, encoding="unicode")


def update_cohis_pipeline_template(xml_content, cohis_token, cohis_datasets):
    """Update COHIS pipeline template with token and dataset parameters"""
    import xml.etree.ElementTree as ET

    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError as e:
        raise ValueError(f"Invalid XML content: {e}") from e

    # Update pipeline parameters
    parameters = root.find("info/parameters")
    if parameters is not None:
        for param in parameters.findall("parameter"):
            name_elem = param.find("name")
            if name_elem is not None:
                if name_elem.text == "COHIS_TOKEN":
                    default_value = param.find("default_value")
                    if default_value is not None:
                        default_value.text = cohis_token
                elif name_elem.text == "COHIS_DATASET":
                    default_value = param.find("default_value")
                    if default_value is not None:
                        # For multiple datasets, join them with semicolon or use the first one
                        if isinstance(cohis_datasets, list):
                            if len(cohis_datasets) == 1:
                                default_value.text = cohis_datasets[0]
                            else:
                                default_value.text = ";".join(cohis_datasets)
                        else:
                            default_value.text = cohis_datasets

    return ET.tostring(root, encoding="unicode")
