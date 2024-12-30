import os
import re
from rest_framework.response import Response
from minio import Minio
from utils.minio import client
from xml.etree.ElementTree import Element, SubElement, ElementTree

import os
import re
from rest_framework.response import Response
from minio import Minio
from utils.minio import client
from xml.etree.ElementTree import Element, SubElement, ElementTree
from rest_framework import status

def generate_hop_pipeline(
    user_id, name, harmonized_schema, transforms, minio_paths
):
    """
    Generate a Hop pipeline dynamically based on user input (transforms, harmonized schema, etc.)

    Args:
        user_id (str): Unique identifier for the user.
        name (str): Name of the new pipeline.
        harmonized_schema (dict): Harmonized schema with field names and types.
        transforms (list): List of transformation dictionaries.
        minio_paths (dict): Dictionary containing the paths for each DAG's input files.

    Returns:
        Response: API response indicating success or failure.
    """
    permitted_characters_regex = re.compile(r"^[a-zA-Z0-9_-]+$")
    if not permitted_characters_regex.search(name):
        return Response(
            {"status": "Fail", "message": "Pipeline name contains unpermitted characters"},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        client.get_object("pipelines", f"pipelines-created/{user_id}/{name}.hpl")
        return Response(
            {
                "status": "Fail",
                "message": f"A pipeline with the name '{name}' already exists.",
            },
            status=status.HTTP_409_CONFLICT,
        )
    except Exception as e:
        pass

    try:
        new_pipeline_path = f"pipelines-created/{user_id}/{name}.hpl"
        create_hop_pipeline(new_pipeline_path, harmonized_schema, transforms, minio_paths)

        return Response(
            {"status": "success", "message": f"Pipeline {name} created successfully."},
            status=status.HTTP_200_OK
        )
    except Exception as e:
        return Response(
            {"status": "Fail", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )



def create_hop_pipeline(pipeline_path, harmonized_schema, transforms, minio_paths):
    """
    Creates the Hop pipeline based on the harmonized schema and transformations.
    This will be written directly to MinIO.

    Args:
        pipeline_path (str): The path where the pipeline will be stored in MinIO.
        harmonized_schema (dict): Harmonized schema with fields and types.
        transforms (list): List of transformation dictionaries (rename, convert, etc.).
        minio_paths (dict): Input paths for the data product Parquet files.
    """
    pipeline = Element("pipeline")

    info = SubElement(pipeline, "info")
    SubElement(info, "name").text = "Merged Pipeline"
    SubElement(info, "description").text = "Pipeline to merge data products"
    SubElement(info, "extended_description").text = "Generated dynamically based on user input"
    SubElement(info, "pipeline_version").text = "1"
    SubElement(info, "status").text = "Production"

    # Step ID counter
    step_id = 0

    # Parquet Input steps for each source file
    for source, path in minio_paths.items():
        step = SubElement(pipeline, "step")
        SubElement(step, "name").text = f"Read {source}"
        SubElement(step, "type").text = "ParquetInput"
        SubElement(step, "description").text = f"Read Parquet data from {source}"
        fields = SubElement(step, "fields")
        for field in harmonized_schema["fields"]:
            field_elem = SubElement(fields, "field")
            SubElement(field_elem, "name").text = field["name"]
            SubElement(field_elem, "type").text = field["type"]
        SubElement(step, "path").text = path
        SubElement(step, "id").text = str(step_id)
        step_id += 1

    # Transformation steps
    for transform in transforms:
        step = SubElement(pipeline, "step")
        SubElement(step, "name").text = f"Transform: {transform['action']}"
        SubElement(step, "type").text = "SelectValues"
        fields = SubElement(step, "fields")
        if transform["action"] == "rename":
            rename_elem = SubElement(fields, "rename")
            SubElement(rename_elem, "source").text = transform["source"]
            SubElement(rename_elem, "target").text = transform["target"]
        elif transform["action"] == "convert":
            convert_elem = SubElement(fields, "convert")
            SubElement(convert_elem, "field").text = transform["field"]
            SubElement(convert_elem, "type").text = transform["type"]
        step_id += 1

    # Save the pipeline XML to a temporary file
    tree = ElementTree(pipeline)
    local_pipeline_path = "/tmp/merged_pipeline.hpl"
    tree.write(local_pipeline_path, encoding="utf-8", xml_declaration=True)
    client.fput_object("pipelines", pipeline_path, local_pipeline_path)
    os.remove(local_pipeline_path)

