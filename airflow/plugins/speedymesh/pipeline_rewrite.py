import os
import xml.etree.ElementTree as ET

from speedymesh.external_files import external_files_prefix

PARQUET_OUTPUT_TARGET = (
    "ftp://${minio_ftp}/data-products/${user_id}/${dag_display_name}/${dag_id}"
)

EXTERNAL_FILES_ROOT = "/files/external_files"
EXTERNAL_FILES_PLACEHOLDER = "${PROJECT_HOME}/external_files/"


class UnsafeExternalFilePath(ValueError):
    """A pipeline referenced an external-files path outside the caller's own directory."""


def _confined_external_file_path(path: str, user_id: str) -> str:
    """
        resolve path and reject it unless it stays under the user's own directory
    """
    user_root = os.path.realpath(os.path.join(EXTERNAL_FILES_ROOT, user_id))
    resolved = os.path.realpath(path)
    if resolved != user_root and not resolved.startswith(user_root + os.sep):
        raise UnsafeExternalFilePath(
            f"external-files reference {path!r} resolves outside {user_root}"
        )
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
    rewritten_prefix = f"/files/{external_files_prefix(user_id)}"

    for transform in root.findall("transform"):
        file_el = transform.find("file")
        if file_el is None:
            continue
        for name_el in file_el.findall("name"):
            text = name_el.text
            if text is None:
                continue
            if text.startswith(EXTERNAL_FILES_PLACEHOLDER):
                text = rewritten_prefix + text[len(EXTERNAL_FILES_PLACEHOLDER):]
            if text.startswith(EXTERNAL_FILES_ROOT):
                _confined_external_file_path(text, user_id)
            name_el.text = text


def rewrite_pipeline_content(content: str, user_id) -> str:
    """
        Rewrite a downloaded .hpl's placeholders for the shared Hop server
    """
    root = ET.fromstring(content)
    _confine_external_file_references(root, user_id)
    updated = ET.tostring(root, encoding="unicode")
    updated = updated.replace("${PROJECT_HOME}", "/files/")

    scoped_prefix = f"/files/{external_files_prefix(user_id)}"
    search_from = 0
    while True:
        idx = updated.find(EXTERNAL_FILES_ROOT + "/", search_from)
        if idx == -1:
            break
        if updated[idx : idx + len(scoped_prefix)] != scoped_prefix:
            raise UnsafeExternalFilePath(
                "pipeline references external_files/ outside the caller's own directory"
            )
        search_from = idx + len(EXTERNAL_FILES_ROOT)

    return update_parquet_filename_in_content(updated, PARQUET_OUTPUT_TARGET)
