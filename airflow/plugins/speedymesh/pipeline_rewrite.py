import os
import re
import xml.etree.ElementTree as ET

from speedymesh.external_files import external_files_prefix

# Hop resolves these at run time; they are not Python placeholders.
PARQUET_OUTPUT_TARGET = "minio://data-products/${user_id}/${dag_display_name}/${dag_id}"

EXTERNAL_FILES_ROOT = "/files/external_files"

# Matches Hop's ${PROJECT_HOME}/external_files/ placeholder tolerant of stray
# slash/dot noise between the two tokens (e.g. "${PROJECT_HOME}//external_files/",
# "${PROJECT_HOME}/./external_files/") - that noise is exactly what let the old
# exact-string prefix check be spelled around.
_PLACEHOLDER_EXTERNAL_FILES = re.compile(r"\$\{PROJECT_HOME\}[/.]*external_files/")

# Any XML text-node token that could be an external-files reference, bounded by
# XML delimiters/whitespace rather than by field name, so references stashed
# outside <file><name> (e.g. TextFileInput's <header><name>) aren't missed.
_EXTERNAL_FILE_TOKEN = re.compile(r"[^<>\s]*external_files[^<>\s]*")


class UnsafeExternalFilePath(ValueError):
    """A pipeline referenced an external-files path outside the caller's own directory."""


def _user_root(user_id) -> str:
    return os.path.normpath(f"/files/{external_files_prefix(user_id)}")


def _is_external_files_reference(resolved: str) -> bool:
    return resolved == EXTERNAL_FILES_ROOT or resolved.startswith(
        EXTERNAL_FILES_ROOT + os.sep
    )


def _assert_confined(resolved: str, text: str, user_id) -> None:
    user_root = _user_root(user_id)
    if resolved != user_root and not resolved.startswith(user_root + os.sep):
        raise UnsafeExternalFilePath(
            f"external-files reference {text!r} resolves outside {user_root}"
        )


def _resolve_placeholder_reference(text: str, user_id):
    """
        Hop's own ${PROJECT_HOME}/external_files/... placeholder carries no
        per-user directory - Hop doesn't know about our scoping. Insert the
        caller's own directory in place of the placeholder, then canonicalize
        the whole result lexically (os.path.normpath - never touches the
        filesystem, since the tree isn't necessarily mounted at the same path
        this runs from, e.g. Airflow mounts it at /hop, not /files) so a '..'
        or extra separator in the tail can't be spelled past confinement.
        Returns None if the text has no such placeholder to resolve.
    """
    match = _PLACEHOLDER_EXTERNAL_FILES.search(text)
    if match is None:
        return None
    user_dir = _user_root(user_id) + "/"
    spliced = text[: match.start()] + user_dir + text[match.end() :]
    return os.path.normpath(spliced)


def _resolve_absolute_reference(text: str):
    """
        Canonicalize a reference that isn't going through the ${PROJECT_HOME}
        placeholder (already absolute, or otherwise pre-formed). Purely
        lexical, same reasoning as above. Returns None if it isn't an
        external-files reference at all.
    """
    resolved = os.path.normpath(text)
    if not _is_external_files_reference(resolved):
        return None
    return resolved


def update_parquet_filename_in_content(xml_content: str, new_filename: str) -> str:
    """
        Point every ParquetFileOutput transform at new_filename
    """
    root = ET.fromstring(xml_content)

    for transform in root.findall("transform"):
        transform_type = transform.find("type")
        if transform_type is not None and transform_type.text == "ParquetFileOutput":
            filename_base = transform.find("filename_base")
            if filename_base is not None:
                filename_base.text = new_filename

    return ET.tostring(root, encoding="unicode")


def _confine_external_file_references(root: ET.Element, user_id: str) -> None:
    for transform in root.findall("transform"):
        file_el = transform.find("file")
        if file_el is None:
            continue
        for name_el in file_el.findall("name"):
            text = name_el.text
            if text is None:
                continue
            resolved = _resolve_placeholder_reference(text, user_id)
            if resolved is None:
                resolved = _resolve_absolute_reference(text)
            if resolved is None:
                continue
            _assert_confined(resolved, text, user_id)
            name_el.text = resolved


def _assert_no_unscoped_external_files(content: str, user_id) -> None:
    """
        Defense in depth: catches external-files references left outside
        <file><name> (e.g. TextFileInput's <header><name>), which the
        structural walk above never visits. By the time this runs,
        ${PROJECT_HOME} has already been expanded document-wide, so any
        remaining reference here is treated as already-absolute - never
        implicitly scoped to the caller.
    """
    for match in _EXTERNAL_FILE_TOKEN.finditer(content):
        candidate = match.group()
        resolved = _resolve_absolute_reference(candidate)
        if resolved is None:
            continue
        _assert_confined(resolved, candidate, user_id)


def rewrite_pipeline_content(content: str, user_id) -> str:
    """
        Rewrite a downloaded .hpl's placeholders for the shared Hop server
    """
    root = ET.fromstring(content)
    _confine_external_file_references(root, user_id)
    updated = ET.tostring(root, encoding="unicode")
    updated = updated.replace("${PROJECT_HOME}", "/files/")

    _assert_no_unscoped_external_files(updated, user_id)

    return update_parquet_filename_in_content(updated, PARQUET_OUTPUT_TARGET)
