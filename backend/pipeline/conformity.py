"""The facts a data product's conformity badge rests on.

A pipeline generated from a connection template reads its source through
fixed steps (the fetch and its checks) pointed at a saved connection. Its
source fingerprint covers exactly that: every step but the Parquet output,
the hops between them and the parameters that say where the data comes from.
The query (data elements, period, FHIR resource, columns, ...) is left out,
so narrowing what is read in Hop keeps the fingerprint; re-pointing or
rewriting the fetch changes it.
"""

import hashlib
import xml.etree.ElementTree as ET

from connection.services import CONNECTION_PARAMETER

# The parameters that locate the source, per connection template.
SOURCE_PARAMETERS = {"ADHMAT_URL", "DHIS2_URL", "FHIR_URL", "API_URL", "FILE_URL"}
# Steps that only say where the result goes, not where it comes from.
OUTPUT_TYPES = {"ParquetFileOutput"}
# Layout, not behaviour: moving a step in Hop must not change the fingerprint.
LAYOUT_TAGS = {"GUI", "description"}


def _is_source_parameter(name):
    return name in SOURCE_PARAMETERS or name.endswith("_CONNECTION") or name.startswith(CONNECTION_PARAMETER)


def _canonical(element):
    """``element`` without layout, its children in a fixed order, as text."""
    copy = ET.Element(element.tag, dict(sorted(element.attrib.items())))
    copy.text = (element.text or "").strip()
    for child in element:
        if child.tag not in LAYOUT_TAGS:
            copy.append(ET.fromstring(_canonical(child)))
    return ET.tostring(copy, encoding="unicode")


def source_fingerprint(pipeline_xml):
    """The sha256 of how ``pipeline_xml`` reads its source (see the module docstring)."""
    root = ET.fromstring(pipeline_xml)
    steps = {
        t.findtext("name"): _canonical(t) for t in root.findall("transform") if t.findtext("type") not in OUTPUT_TYPES
    }
    hops = sorted(
        (h.findtext("from") or "", h.findtext("to") or "", h.findtext("enabled") or "")
        for h in root.findall("order/hop")
        if h.findtext("from") in steps and h.findtext("to") in steps
    )
    parameters = sorted(
        (p.findtext("name"), (p.findtext("default_value") or "").strip())
        for p in root.findall("info/parameters/parameter")
        if _is_source_parameter(p.findtext("name") or "")
    )
    digest = hashlib.sha256()
    for name in sorted(steps):
        digest.update(steps[name].encode("utf-8"))
    digest.update(repr((hops, parameters)).encode("utf-8"))
    return digest.hexdigest()
