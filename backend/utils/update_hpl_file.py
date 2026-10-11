import logging
import re
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit, urlunsplit

logger = logging.getLogger(__name__)

# The endpoint the template calls. Everything before it is the server, and that
# is what gets replaced with the one the caller chose.
ANALYTICS_ENDPOINT = "api/analytics.json"

API_ROOT_IN_URL = re.compile(r"/(api/)")


def dhis2_api_root(base_url: str) -> str:
    """The server root an ``api/...`` endpoint is joined onto.

    The field asks for a domain, but our own documentation and DHIS2's both show
    examples ending in ``/api/``, and that is what people paste. Joined naively
    that produces ``/api/api/...`` and DHIS2 answers 404 (SPEED-1050).

    The URL is parsed rather than concatenated. Everything after the path used
    to travel with it, so ``https://host/dhis?tenant=1`` became
    ``https://host/dhis?tenant=1/api/analytics.json`` -- the analytics call
    swallowed into the query string, and a pipeline that reads from nowhere.
    The SSRF allowlist passes both, because it only inspects scheme, host and
    address (SPEED-1060).
    """
    if not isinstance(base_url, str):
        raise ValueError("The DHIS2 server must be a URL")

    parsed = urlsplit(base_url)

    if parsed.query:
        raise ValueError("The DHIS2 server must not carry a query string")
    if parsed.fragment:
        raise ValueError("The DHIS2 server must not carry a fragment")

    path = parsed.path if parsed.path.endswith("/") else parsed.path + "/"
    if path.endswith("/api/"):
        path = path[: -len("api/")]

    return urlunsplit((parsed.scheme, parsed.netloc, path, "", ""))


def called_urls(root):
    """Every URL in the template that the pipeline will actually request.

    Hop keeps them in several shapes - a literal ``<url>`` on a REST transform,
    a ``<data><line><item>`` of a data grid, a ``<nullif>`` default on a
    generated field - so this looks for the shape of a URL anywhere under a
    transform rather than for a fixed set of tags. Anything outside a transform
    is not called: a ``<notepad>`` is a comment on the canvas, and rewriting a
    documentation link to the user's own server would only make the note wrong.
    """
    for transform in root.findall("transform"):
        for element in transform.iter():
            text = (element.text or "").strip()
            if text.startswith("http://") or text.startswith("https://"):
                yield transform, element, text


def point_every_call_at(root, base_url):
    """Rewrite every called URL to ``base_url``, or refuse the whole template.

    SPEED-1071: this used to rewrite the single ``api/analytics.json`` call and
    leave every other transform on whatever host the template shipped with - in
    the DHIS2 template, a deployment unrelated to this platform. A pipeline
    built for one server then quietly read part of its data from another, and
    the wizard's credentials were written into that transform too.
    """
    api_root = dhis2_api_root(base_url)
    for transform, element, url in called_urls(root):
        at = API_ROOT_IN_URL.search(url)
        if at is None:
            raise ValueError(
                "The transform %r calls %s, which has no /api/ path this wizard "
                "can point at %s. Creating the pipeline would send your "
                "credentials to that server." % (transform.findtext("name"), url, base_url)
            )
        element.text = api_root + url[at.start() + 1 :]


def write_credentials(root, username, encrypted_password):
    """Write the wizard's login into every transform that carries one."""
    for transform in root.findall("transform"):
        if username:
            login = transform.find("httpLogin")
            if login is not None:
                login.text = username
        if encrypted_password:
            password = transform.find("httpPassword")
            if password is not None:
                password.text = encrypted_password


def update_hpl_file_data(
    xml_content,
    dataElements,
    period,
    orgUnitLevel,
    base_url=None,
    username=None,
    encrypted_password=None,
):
    """Write the wizard's answers into a copy of the DHIS2 template.

    The three parameters were always written. The server and the user were not:
    they stayed at whatever the template carried, which is a playground instance
    pinned to a DHIS2 version that no longer exists, so every pipeline created
    through the wizard read from a host answering 404 and produced one empty row
    (SPEED-1056). The wizard has always sent both; they were simply dropped.

    SPEED-1071: the server is now written to every call the template makes, not
    only to the analytics one, and the credentials are written only once that
    has succeeded. A template this wizard cannot fully repoint is refused, so a
    created pipeline never carries a host the user was not asked about and never
    posts their password to one.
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
                        item.text = (
                            item.text.replace("<data_elements_id>", dataElements_str)
                            .replace("<period_type>", period)
                            .replace("<orgUnitLevel>", orgUnitLevel)
                        )
                        if base_url and ANALYTICS_ENDPOINT not in item.text:
                            raise ValueError(
                                "The DHIS2 template does not call %s, so its server "
                                "cannot be replaced" % ANALYTICS_ENDPOINT
                            )
                        logger.debug("Updated HPL data source item")
                        found = True
                        break
    if not found:
        raise ValueError("The DHIS2 template carries no analytics request to configure")

    # The period is read twice. The analytics URL above asks DHIS2 for it, and
    # the ``Data period`` row generator carries it downstream to the switch that
    # picks the date conversion for that period type. Only the URL was written,
    # so a monthly request was converted by the weekly branch and died on the
    # first row (SPEED-1085).
    period_written = False
    for transform in root.findall("transform"):
        if transform.findtext("type") != "RowGenerator":
            continue
        for field in transform.findall("fields/field"):
            if field.findtext("name") == "period":
                nullif = field.find("nullif")
                if nullif is None:
                    nullif = ET.SubElement(field, "nullif")
                nullif.text = period
                period_written = True
    if not period_written:
        raise ValueError("The DHIS2 template carries no period row generator to configure")

    if base_url:
        point_every_call_at(root, base_url)

    if username or encrypted_password:
        if not base_url:
            raise ValueError(
                "A DHIS2 server is required before credentials can be written "
                "into the pipeline: the template's own hosts are not yours."
            )
        write_credentials(root, username, encrypted_password)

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


def set_pipeline_parameter(xml_content, name, default_value, description=""):
    """Declare (or overwrite) a pipeline parameter in ``<info><parameters>``.

    Child order matters: the Airflow Hop plugin reads a parameter's name and
    value positionally (``parameter[0]``, ``parameter[1]``), so ``name`` comes
    first and ``default_value`` second, as Hop itself writes them.
    """
    root = ET.fromstring(xml_content)
    info = root.find("info")
    if info is None:
        raise ValueError("The pipeline file has no <info> section")
    parameters = info.find("parameters")
    if parameters is None:
        parameters = ET.SubElement(info, "parameters")
    for parameter in parameters.findall("parameter"):
        if parameter.findtext("name") == name:
            parameters.remove(parameter)
    parameter = ET.SubElement(parameters, "parameter")
    ET.SubElement(parameter, "name").text = name
    ET.SubElement(parameter, "default_value").text = default_value
    ET.SubElement(parameter, "description").text = description
    return ET.tostring(root, encoding="unicode")
