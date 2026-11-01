import copy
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
    if _declares(root, TEMPLATE_PARAMETERS):
        _write_template_parameters(root, dataElements, period, orgUnitLevel, base_url)
    else:
        _write_legacy_placeholders(root, dataElements, period, orgUnitLevel, base_url)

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


# The current template reads everything it asks DHIS2 for from these pipeline
# parameters, so it also runs as is in the Hop editor. Older copies (templates
# users saved before it changed) still carry <placeholders> in a data grid and
# go through _write_legacy_placeholders.
TEMPLATE_PARAMETERS = ("DHIS2_URL", "DHIS2_DATA", "DHIS2_PERIOD", "DHIS2_ORG_UNIT_LEVEL")

# Each value lands inside the analytics query string. Ids, relative period
# names, ISO periods and level numbers only ever use these characters, and
# none of them can end the parameter or start another one.
_QUERY_SAFE = re.compile(r"^[A-Za-z0-9_.\-]+$")


def _declares(root, names):
    declared = {p.findtext("name") for p in root.findall("info/parameters/parameter")}
    return all(name in declared for name in names)


def _query_value(label, values):
    for value in values:
        if not isinstance(value, str) or not _QUERY_SAFE.match(value):
            raise ValueError("The DHIS2 %s %r cannot be used in an analytics request" % (label, value))
    return ";".join(values)


def _write_template_parameters(root, dataElements, period, orgUnitLevel, base_url):
    values = {
        "DHIS2_DATA": _query_value("data element", list(dataElements or [])),
        "DHIS2_PERIOD": _query_value("period", [p for p in str(period or "").split(";") if p]),
        "DHIS2_ORG_UNIT_LEVEL": _query_value("organisation unit level", [str(orgUnitLevel or "")]),
    }
    if not values["DHIS2_DATA"] or not values["DHIS2_PERIOD"]:
        raise ValueError("Choose at least one data element and a period")
    if base_url:
        values["DHIS2_URL"] = dhis2_api_root(base_url)
    for parameter in root.findall("info/parameters/parameter"):
        name = parameter.findtext("name")
        if name in values:
            default = parameter.find("default_value")
            if default is None:
                default = ET.SubElement(parameter, "default_value")
            default.text = values[name]


def _write_legacy_placeholders(root, dataElements, period, orgUnitLevel, base_url):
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


# The FHIR template (Reading-Data-From-FHIR-Server.hpl) asks the server for
# what these parameters say; its fetch step re-checks every value at run time.
FHIR_TEMPLATE_PARAMETERS = ("FHIR_URL", "FHIR_RESOURCE", "FHIR_SEARCH", "FHIR_COLUMNS", "FHIR_CONNECTION")
FHIR_BASE_COLUMNS = ("resource_type", "id", "last_updated", "resource_json")
_FHIR_RESOURCE = re.compile(r"^[A-Z][A-Za-z]+$")
_FHIR_COLUMN = re.compile(
    r"^([A-Za-z_][A-Za-z0-9_]*)(?::([a-z]+))?=([A-Za-z][A-Za-z0-9]*(?:\[\d+\])?(?:\.[A-Za-z][A-Za-z0-9]*(?:\[\d+\])?)*)$"
)

# A chosen column's type, as the templates' fetch steps write the value, and
# the (Hop type, format) the JSON reader reads it with.
COLUMN_TYPES = {
    "text": ("String", ""),
    "number": ("Number", ""),
    "integer": ("Integer", ""),
    "boolean": ("Boolean", ""),
    "date": ("Date", "yyyy-MM-dd"),
    "datetime": ("Date", "yyyy-MM-dd HH:mm:ss"),
}


def _column_spec(columns):
    """The parameter value for chosen ``(name, type, path)`` columns; text needs no type."""
    return ";".join(f"{name}={path}" if kind == "text" else f"{name}:{kind}={path}" for name, kind, path in columns)


def _write_reader_fields(root, base_columns, chosen, label):
    """List ``base_columns`` and the ``chosen`` columns in the template's JSON reader.

    A base column is a name (text) or a ``(name, type)`` pair.
    """
    reader = next((t for t in root.findall("transform") if t.findtext("type") == "JsonInput"), None)
    fields = reader.find("fields") if reader is not None else None
    if fields is None or fields.find("field") is None:
        raise ValueError("The %s template carries no JSON reader to configure" % label)
    model = fields.find("field")
    for field in list(fields):
        fields.remove(field)
    base = [(column, "text") if isinstance(column, str) else column for column in base_columns]
    for name, kind in base + [(name, kind) for name, kind, _ in chosen]:
        field = copy.deepcopy(model)
        hop_type, hop_format = COLUMN_TYPES[kind]
        field.find("name").text = name
        field.find("path").text = "$.rows[*].%s" % name
        field.find("type").text = hop_type
        if field.find("format") is None:
            ET.SubElement(field, "format")
        field.find("format").text = hop_format or None
        fields.append(field)


_FHIR_CONNECTION_KEY = re.compile(r"^[0-9A-F]{8}$")


# The ADHMAT template reads its whole source from a saved connection. The
# address is kept in the pipeline for editing and inspection; the share
# credential and the expected identity arrive only as run-time variables.
ADHMAT_TEMPLATE_PARAMETERS = ("ADHMAT_URL", "ADHMAT_CONNECTION")


def _standard_https_port(parsed):
    try:
        return parsed.port in (None, 443)
    except ValueError:
        return False


def update_adhmat_template(xml_content, base_url=None, connection_key=None):
    """Point an ADHMAT template at a saved connection without copying its secret."""
    root = ET.fromstring(xml_content)
    if not _declares(root, ADHMAT_TEMPLATE_PARAMETERS):
        raise ValueError("This is not the ADHMAT template: its parameters are missing")
    if connection_key is not None and not _FHIR_CONNECTION_KEY.match(connection_key):
        raise ValueError("Invalid connection key")

    values = {}
    if base_url:
        parsed = urlsplit(base_url)
        if (
            parsed.scheme != "https"
            or not parsed.netloc
            or parsed.query
            or parsed.fragment
            or parsed.username
            or parsed.password
            or not _standard_https_port(parsed)
        ):
            raise ValueError(
                "The ADHMAT server must be an https base address on port 443 without a login, query or fragment"
            )
        values["ADHMAT_URL"] = base_url if base_url.endswith("/") else base_url + "/"
    if connection_key is not None:
        values["ADHMAT_CONNECTION"] = connection_key
    for parameter in root.findall("info/parameters/parameter"):
        name = parameter.findtext("name")
        if name in values:
            default = parameter.find("default_value")
            if default is None:
                default = ET.SubElement(parameter, "default_value")
            default.text = values[name]
    return ET.tostring(root, encoding="unicode")


def fhir_columns(spec):
    """``name=path;name:type=path`` as [(name, type, path)], refusing what the template would."""
    columns, seen = [], set(FHIR_BASE_COLUMNS)
    for entry in [part for part in str(spec or "").split(";") if part]:
        match = _FHIR_COLUMN.match(entry)
        if not match or (match.group(2) or "text") not in COLUMN_TYPES:
            raise ValueError("The FHIR column %r must look like name=path.to.field[0] or name:number=path" % entry)
        name, kind, path = match.group(1), match.group(2) or "text", match.group(3)
        if name in seen:
            raise ValueError("The FHIR column name %r is used twice or is reserved" % name)
        seen.add(name)
        columns.append((name, kind, path))
    return columns


def update_fhir_template(xml_content, resource, search="", columns="", base_url=None, connection_key=None):
    """Write the wizard's answers into a copy of the FHIR template.

    The JSON reader needs its fields listed, so the chosen columns are written
    there too; the parquet output lists none and writes whatever it receives.
    """
    root = ET.fromstring(xml_content)
    if not _declares(root, FHIR_TEMPLATE_PARAMETERS):
        raise ValueError("This is not the FHIR template: its parameters are missing")
    if not _FHIR_RESOURCE.match(str(resource or "")):
        raise ValueError("Choose a FHIR resource type such as Patient or Immunization")
    search = str(search or "").strip()
    if any(ch.isspace() for ch in search) or "#" in search or search.startswith("?") or "_count=" in search:
        raise ValueError("The FHIR search must be parameters such as status=completed&date=ge2026-01-01")
    chosen = fhir_columns(columns)
    if connection_key is not None and not _FHIR_CONNECTION_KEY.match(connection_key):
        raise ValueError("Invalid connection key")

    values = {
        "FHIR_RESOURCE": resource,
        "FHIR_SEARCH": search,
        "FHIR_COLUMNS": _column_spec(chosen),
    }
    if base_url:
        parsed = urlsplit(base_url)
        if parsed.scheme != "https" or not parsed.netloc or parsed.query or parsed.fragment:
            raise ValueError("The FHIR server must be an https base address")
        values["FHIR_URL"] = base_url if base_url.endswith("/") else base_url + "/"
    if connection_key is not None:
        values["FHIR_CONNECTION"] = connection_key
    for parameter in root.findall("info/parameters/parameter"):
        name = parameter.findtext("name")
        if name in values:
            default = parameter.find("default_value")
            if default is None:
                default = ET.SubElement(parameter, "default_value")
            default.text = values[name]

    _write_reader_fields(root, FHIR_BASE_COLUMNS, chosen, "FHIR")
    return ET.tostring(root, encoding="unicode")


# The REST API template (Reading-Data-From-API.hpl) calls what these
# parameters say; its fetch step re-checks every value at run time.
API_TEMPLATE_PARAMETERS = (
    "API_URL",
    "API_PATH",
    "API_QUERY",
    "API_ROWS_PATH",
    "API_NEXT_PATH",
    "API_PAGING",
    "API_PAGE_PARAM",
    "API_SIZE_PARAM",
    "API_PAGE_SIZE",
    "API_PAGE_START",
    "API_COLUMNS",
    "API_CONNECTION",
)
API_ROW_JSON = "row_json"
# A field path: keys separated by dots, each optionally indexed (data.items[0]).
API_FIELD_SEGMENT = r"[^.\[\];=\s]+(?:\[\d+\])?"
API_FIELD_PATH = re.compile(rf"^{API_FIELD_SEGMENT}(?:\.{API_FIELD_SEGMENT})*$")
_API_COLUMN_NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_API_PATH = re.compile(r"^[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$")
_API_DOT_SEGMENT = re.compile(r"(^|/)\.\.?(/|$)")
API_PAGING = ("none", "next_link", "page", "offset")
_API_PARAM_NAME = re.compile(r"^[A-Za-z0-9_.$\-\[\]]+$")


def check_api_request(path, query):
    """``(path, query)`` stripped, or ValueError when they could change where a request goes."""
    path, query = str(path or "").strip(), str(query or "").strip()
    if not _API_PATH.match(path) or path.startswith("/") or _API_DOT_SEGMENT.search(path):
        raise ValueError("The path must be a path under the base URL, such as v1/indicators.")
    if any(ch.isspace() for ch in query) or "#" in query or query.startswith("?"):
        raise ValueError("The query must be parameters such as country=KEN&year=2026, with spaces written as %20.")
    return path, query


def api_columns(spec):
    """``name=path;name:type=path`` as [(name, type, path)], refusing what the template would."""
    columns, seen = [], {API_ROW_JSON}
    for entry in [part for part in str(spec or "").split(";") if part]:
        head, _, path = entry.partition("=")
        name, _, kind = head.partition(":")
        kind = kind or "text"
        if not _API_COLUMN_NAME.match(name) or kind not in COLUMN_TYPES or not API_FIELD_PATH.match(path):
            raise ValueError("The API column %r must look like name=path.to.field[0] or name:number=path" % entry)
        if name in seen:
            raise ValueError("The API column name %r is used twice or is reserved" % name)
        seen.add(name)
        columns.append((name, kind, path))
    return columns


def api_paging(paging, next_path, query, page_param="", size_param="", page_size="", page_start=""):
    """The paging parameters of the API template, or ValueError.

    ``paging`` defaults to next_link when a next-page field is given, else to
    one request.
    """
    paging = str(paging or "") or ("next_link" if next_path else "none")
    if paging not in API_PAGING:
        raise ValueError("Paging must be one of: %s" % ", ".join(API_PAGING))
    if paging == "next_link" and not next_path:
        raise ValueError("Paging by next-page link needs the next page field")
    values = {
        "API_PAGING": paging,
        "API_PAGE_PARAM": "",
        "API_SIZE_PARAM": "",
        "API_PAGE_SIZE": "",
        "API_PAGE_START": "",
    }
    if paging not in ("page", "offset"):
        return values
    page_param, size_param = str(page_param or "").strip(), str(size_param or "").strip()
    page_size, page_start = str(page_size or "").strip(), str(page_start or "").strip()
    for label, name in (("page", page_param), ("page size", size_param)):
        if name and re.search(r"(^|&)%s=" % re.escape(name), query):
            raise ValueError("Remove %s= from the query: paging sets the %s parameter" % (name, label))
    if not _API_PARAM_NAME.match(page_param):
        raise ValueError("Paging by %s needs the query parameter it sets, such as %s" % (paging, paging))
    if size_param and not _API_PARAM_NAME.match(size_param):
        raise ValueError("The page size parameter must be a name such as limit or per_page")
    if (page_size and not re.match(r"^[1-9]\d{0,5}$", page_size)) or (size_param and not page_size):
        raise ValueError("The page size must be a number of rows, and is needed with its parameter")
    if page_start and not re.match(r"^\d{1,9}$", page_start):
        raise ValueError("The first page must be a whole number")
    values.update(
        API_PAGE_PARAM=page_param, API_SIZE_PARAM=size_param, API_PAGE_SIZE=page_size, API_PAGE_START=page_start
    )
    return values


def update_api_template(
    xml_content,
    path="",
    query="",
    rows_path="",
    next_path="",
    columns="",
    base_url=None,
    connection_key=None,
    paging="",
    page_param="",
    size_param="",
    page_size="",
    page_start="",
):
    """Write the wizard's answers into a copy of the REST API template.

    As for FHIR, the JSON reader needs its fields listed, so the chosen
    columns are written there too.
    """
    root = ET.fromstring(xml_content)
    if not _declares(root, API_TEMPLATE_PARAMETERS):
        raise ValueError("This is not the REST API template: its parameters are missing")
    path, query = check_api_request(path, query)
    rows_path, next_path = str(rows_path or "").strip(), str(next_path or "").strip()
    for label, value in (("rows path", rows_path), ("next page path", next_path)):
        if value and not API_FIELD_PATH.match(value):
            raise ValueError("The %s must look like data.items" % label)
    chosen = api_columns(columns)
    if connection_key is not None and not _FHIR_CONNECTION_KEY.match(connection_key):
        raise ValueError("Invalid connection key")
    paged = api_paging(paging, next_path, query, page_param, size_param, page_size, page_start)

    values = {
        **paged,
        "API_PATH": path,
        "API_QUERY": query,
        "API_ROWS_PATH": rows_path,
        "API_NEXT_PATH": next_path,
        "API_COLUMNS": _column_spec(chosen),
    }
    if base_url:
        parsed = urlsplit(base_url)
        if parsed.scheme != "https" or not parsed.netloc or parsed.query or parsed.fragment:
            raise ValueError("The API must be an https base address")
        values["API_URL"] = base_url if base_url.endswith("/") else base_url + "/"
    if connection_key is not None:
        values["API_CONNECTION"] = connection_key
    for parameter in root.findall("info/parameters/parameter"):
        name = parameter.findtext("name")
        if name in values:
            default = parameter.find("default_value")
            if default is None:
                default = ET.SubElement(parameter, "default_value")
            default.text = values[name]

    _write_reader_fields(root, [API_ROW_JSON], chosen, "REST API")
    return ET.tostring(root, encoding="unicode")


# The web CSV template (Reading-CSV-From-Web-Address.hpl) downloads the
# connection's address (or FILE_URL without a connection) and reads the columns named in FILE_COLUMNS by their header; its download
# step re-checks every value at run time.
WEB_FILE_TEMPLATE_PARAMETERS = ("FILE_URL", "FILE_DELIMITER", "FILE_COLUMNS", "FILE_CONNECTION")
WEB_FILE_ROW_NUMBER = "row_number"
WEB_FILE_DELIMITERS = ("auto", "comma", "semicolon", "tab", "pipe")
# A header may hold spaces and most punctuation, but not the separators of
# FILE_COLUMNS itself.
WEB_FILE_HEADER = re.compile(r"^[^;=\r\n]+$")


def check_web_file_url(url):
    """``url`` if it is an https address with a host and no fragment or login, else ValueError."""
    parsed = urlsplit(str(url or ""))
    if parsed.scheme != "https" or not parsed.netloc or parsed.fragment or any(ch.isspace() for ch in str(url)):
        raise ValueError("The file must be an https address without spaces or #.")
    # A user name or password in the address would bypass the sign-in fields.
    if "@" in parsed.netloc:
        raise ValueError("Put the user name and password in the sign-in fields, not in the file's address.")
    return str(url)


def web_file_columns(spec):
    """``name=Header;name:type=Header`` as [(name, type, header)], refusing what the template would."""
    columns, seen = [], {WEB_FILE_ROW_NUMBER}
    for entry in [part for part in str(spec or "").split(";") if part]:
        head, _, header = entry.partition("=")
        name, _, kind = head.partition(":")
        kind, header = kind or "text", header.strip()
        if not _API_COLUMN_NAME.match(name) or kind not in COLUMN_TYPES or not WEB_FILE_HEADER.match(header):
            raise ValueError("The file column %r must look like name=Header or name:number=Header" % entry)
        if name in seen:
            raise ValueError("The file column name %r is used twice or is reserved" % name)
        seen.add(name)
        columns.append((name, kind, header))
    if not columns:
        raise ValueError("Choose at least one column of the file")
    return columns


def update_web_file_template(xml_content, url, delimiter="auto", columns="", connection_key=None):
    """Write the wizard's answers into a copy of the web CSV template."""
    root = ET.fromstring(xml_content)
    if not _declares(root, WEB_FILE_TEMPLATE_PARAMETERS):
        raise ValueError("This is not the web CSV template: its parameters are missing")
    url = check_web_file_url(url)
    if delimiter not in WEB_FILE_DELIMITERS:
        raise ValueError("The delimiter must be one of: %s" % ", ".join(WEB_FILE_DELIMITERS))
    chosen = web_file_columns(columns)
    if connection_key is not None and not _FHIR_CONNECTION_KEY.match(connection_key):
        raise ValueError("Invalid connection key")

    values = {"FILE_URL": url, "FILE_DELIMITER": delimiter, "FILE_COLUMNS": _column_spec(chosen)}
    if connection_key is not None:
        # The address can carry a secret (a presigned or SAS link), so with a
        # connection it arrives at run time as SM_CONN_<key>_BASE_URL, like the
        # login, and the pipeline file keeps none.
        values["FILE_URL"] = ""
        values["FILE_CONNECTION"] = connection_key
    for parameter in root.findall("info/parameters/parameter"):
        name = parameter.findtext("name")
        if name in values:
            default = parameter.find("default_value")
            if default is None:
                default = ET.SubElement(parameter, "default_value")
            default.text = values[name]
    _write_reader_fields(root, [(WEB_FILE_ROW_NUMBER, "integer")], chosen, "web CSV")
    return ET.tostring(root, encoding="unicode")
