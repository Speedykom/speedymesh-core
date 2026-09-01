import xml.etree.ElementTree as ET

from speedymesh.external_files import external_files_prefix

PARQUET_OUTPUT_TARGET = (
    "ftp://${minio_ftp}/data-products/${user_id}/${dag_display_name}/${dag_id}"
)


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


def rewrite_pipeline_content(content: str, user_id) -> str:
    """
        Rewrite a downloaded .hpl's placeholders for the shared Hop server
    """
    updated = content.replace(
        "${PROJECT_HOME}/external_files/",
        f"/files/{external_files_prefix(user_id)}",
    )
    updated = updated.replace("${PROJECT_HOME}", "/files/")
    return update_parquet_filename_in_content(updated, PARQUET_OUTPUT_TARGET)
