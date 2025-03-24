from datetime import datetime
import os
import re
import json
import xml
from rest_framework import status
from rest_framework.response import Response
from minio import Minio
from utils.minio import client
from xml.etree.ElementTree import Element, SubElement, ElementTree, tostring
from pipeline.validator import check_pipeline_validity
from pipeline.metadata_helper import (
    save_pipeline_metadata,
)


def generate_hop_pipeline(user_id, name, harmonized_schema, transforms, input_paths):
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
    validation_errors = validate_harmonized_schema(harmonized_schema, transforms)
    if validation_errors:
        return Response({"status": "Fail", "message": validation_errors}, status=status.HTTP_400_BAD_REQUEST)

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
    except Exception:
        pass

    schema_errors = validate_harmonized_schema(harmonized_schema, transforms)
    if schema_errors:
        return Response(
            {"status": "Fail", "message": "Invalid harmonized schema.", "errors": schema_errors},
            status=status.HTTP_400_BAD_REQUEST
        )

    validation_errors = validate_transforms(transforms)
    if validation_errors:
        return Response(
            {"status": "Fail", "message": "Invalid transforms.", "errors": validation_errors},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        new_pipeline_path = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        create_hop_pipeline(new_pipeline_path, harmonized_schema, transforms, input_paths, name)
        # Create metadata for the new pipeline
        valid_pipeline, check_text = check_pipeline_validity(name, user_id)
        metadata = {
            "created": datetime.utcnow().isoformat(),
            "check_status": "success" if valid_pipeline else "failed",
            "check_text": check_text,
        }
        save_pipeline_metadata(client, user_id, name, metadata)

        return Response(
            {"status": "success", "message": f"Pipeline {name} created successfully."},
            status=status.HTTP_200_OK
        )
    except Exception as e:
        return Response(
            {"status": "Fail", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


def validate_harmonized_schema(harmonized_schema, transforms):
    """
    Validates the harmonized schema and extracts transformation operations.

    Args:
        harmonized_schema (dict): The harmonized schema with fields and potential transformations.
        transforms (list): List of transformations provided separately.

    Returns:
        list: A list of validation errors, if any.
    """
    errors = []
    if not isinstance(harmonized_schema, dict) or "fields" not in harmonized_schema:
        return ["Invalid harmonized schema format."]

    existing_fields = set()
    for field in harmonized_schema["fields"]:
        if isinstance(field["name"], dict) and "transform" in field["name"]:
            transform = field["name"]
            if transform["transform"] == "rename":
                source_field = transform["parameters"]["source_field"]
                target_field = transform["parameters"]["target_field"]
                if source_field in existing_fields:
                    errors.append(f"Conflicting rename: '{source_field}' is already defined.")
                existing_fields.add(target_field)
            else:
                errors.append(f"Unsupported transformation in schema: {transform['transform']}")
        else:
            existing_fields.add(field["name"])

    return errors


def create_hop_pipeline(pipeline_path, harmonized_schema, transforms, minio_paths, name):
    """
    Creates the Hop pipeline based on the harmonized schema and transformations.
    This will be written directly to MinIO.

    Args:
        pipeline_path (str): The path where the pipeline will be stored in MinIO.
        harmonized_schema (dict): Harmonized schema with fields and types.
        transforms (list): List of validated transformation dictionaries.
        minio_paths (dict): Input paths for the data product Parquet files.
    """
    pipeline = Element("pipeline")

    # ----- Pipeline Metadata -----
    info = SubElement(pipeline, "info")
    SubElement(info, "name").text = name
    SubElement(info, "name_sync_with_filename").text = "Y"
    SubElement(info, "description")
    SubElement(info, "extended_description")
    SubElement(info, "pipeline_version")
    SubElement(info, "pipeline_type").text = "Normal"
    SubElement(info, "parameters")
    SubElement(info, "capture_transform_performance").text = "N"
    SubElement(info, "transform_performance_capturing_delay").text = "1000"
    SubElement(info, "transform_performance_capturing_size_limit").text = "100"
    SubElement(info, "created_user").text = "-"
    SubElement(info, "created_date").text = "2025/02/26 12:00:00"
    SubElement(info, "modified_user").text = "-"
    SubElement(info, "modified_date").text = "2025/02/26 12:00:00"

    # ----- Notepad (Mandatory Notes) -----
    notepads = SubElement(pipeline, "notepads")
    notepad = SubElement(notepads, "notepad")
    SubElement(notepad, "backgroundcolorblue").text = "90"
    SubElement(notepad, "backgroundcolorgreen").text = "98"
    SubElement(notepad, "backgroundcolorred").text = "188"
    SubElement(notepad, "bordercolorblue").text = "90"
    SubElement(notepad, "bordercolorgreen").text = "58"
    SubElement(notepad, "bordercolorred").text = "14"
    SubElement(notepad, "fontbold").text = "N"
    SubElement(notepad, "fontcolorblue").text = "90"
    SubElement(notepad, "fontcolorgreen").text = "58"
    SubElement(notepad, "fontcolorred").text = "14"
    SubElement(notepad, "fontitalic").text = "N"
    SubElement(notepad, "fontname").text = ".AppleSystemUIFont"
    SubElement(notepad, "fontsize").text = "13"
    SubElement(notepad, "height").text = "138"
    SubElement(notepad, "xloc").text = "944"
    SubElement(notepad, "yloc").text = "256"
    SubElement(notepad, "width").text = "333"

    # ----- Transforms -----
    transform_steps = []
    step_id = 0
    x_position = 100
    y_position = 100

    # 1. Read Parquet Files
    input_steps = []
    all_fields = set()
    for source, path in minio_paths.items():
        step = SubElement(pipeline, "transform")
        SubElement(step, "name").text = f"Read {source}"
        SubElement(step, "type").text = "ParquetFileInput"
        SubElement(step, "description").text = f"Read data from {source}"
        SubElement(step, "distribute").text = "Y"
        SubElement(step, "copies").text = "1"

        # Define fields from schema
        fields = SubElement(step, "fields")
        for field in harmonized_schema["fields"]:
            field_elem = SubElement(fields, "field")
            SubElement(field_elem, "source_field").text = field["name"]
            SubElement(field_elem, "target_field").text = field["name"]
            SubElement(field_elem, "target_type").text = field["type"]
            all_fields.add(field["name"])

        SubElement(step, "filename_field").text = path
        gui = SubElement(step, "GUI")
        SubElement(gui, "xloc").text = str(x_position)
        SubElement(gui, "yloc").text = str(y_position)
        input_steps.append(step)
        transform_steps.append(step)
        step_id += 1
        x_position += 200

    # 2. Stream Schema Merge Step
    merge_step = SubElement(pipeline, "transform")
    SubElement(merge_step, "name").text = "Stream Schema Merge"
    SubElement(merge_step, "type").text = "StreamSchema"
    SubElement(merge_step, "description").text = "Merging schemas from all inputs"
    SubElement(merge_step, "distribute").text = "Y"
    SubElement(merge_step, "custom_distribution")
    SubElement(merge_step, "copies").text = "1"

    partitioning = SubElement(merge_step, "partitioning")
    SubElement(partitioning, "method").text = "none"
    SubElement(partitioning, "schema_name")

    transforms_elem = SubElement(merge_step, "transforms")
    for step in input_steps:
        transform_elem = SubElement(transforms_elem, "transform")
        name_elem = SubElement(transform_elem, "name")
        name_elem.text = step.find("name").text
    SubElement(merge_step, "attributes")
    gui = SubElement(merge_step, "GUI")
    SubElement(gui, "xloc").text = str(x_position)
    SubElement(gui, "yloc").text = str(y_position)

    transform_steps.append(merge_step)
    step_id += 1
    x_position += 200

    # Check if "delete" transform exists
    delete_fields = []
    for transform in transforms:
        if transform["name"] == "delete":
            delete_fields.append(transform["parameters"]["fields"])

    # Select Values Step to Remove Fields
    if delete_fields:
        select_values_step = SubElement(pipeline, "transform")
        SubElement(select_values_step, "name").text = "Select values"
        SubElement(select_values_step, "type").text = "SelectValues"
        SubElement(select_values_step, "description").text = "Remove specified fields"
        SubElement(select_values_step, "copies").text = "1"

        fields_elem = SubElement(select_values_step, "fields")
        SubElement(fields_elem, "select_unspecified").text = "N"

        # Add fields to be removed
        remove_elem = SubElement(fields_elem, "remove")
        for field in delete_fields:
            field_elem = SubElement(remove_elem, "name")
            field_elem.text = field

        gui = SubElement(select_values_step, "GUI")
        SubElement(gui, "xloc").text = str(x_position)
        SubElement(gui, "yloc").text = str(y_position)

        transform_steps.append(select_values_step)
        x_position += 200

    # 3. Write Output
    output_step = SubElement(pipeline, "transform")
    SubElement(output_step, "name").text = "Parquet File Output"
    SubElement(output_step, "type").text = "ParquetFileOutput"
    SubElement(output_step, "description").text = "Write merged data to Parquet"
    SubElement(output_step, "filename_base").text = "merged_output"
    SubElement(output_step, "copies").text = "1"
    SubElement(output_step, "filename_ext").text = "parquet"
    gui = SubElement(output_step, "GUI")
    SubElement(gui, "xloc").text = str(x_position)
    SubElement(gui, "yloc").text = str(y_position)
    transform_steps.append(output_step)

    # ----- Hops -----
    order = SubElement(pipeline, "order")

    # Connect Reads -> Stream Schema Merge
    for step in input_steps:
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = step.find("name").text
        SubElement(hop, "to").text = merge_step.find("name").text
        SubElement(hop, "enabled").text = "Y"

    # Connect Stream Schema Merge -> Select Values (if delete transform exists)
    if delete_fields:
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = merge_step.find("name").text
        SubElement(hop, "to").text = select_values_step.find("name").text
        SubElement(hop, "enabled").text = "Y"

        # Connect Select Values -> Output
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = select_values_step.find("name").text
        SubElement(hop, "to").text = output_step.find("name").text
        SubElement(hop, "enabled").text = "Y"
    else:
        # If no delete transform, connect Stream Schema Merge directly to Output
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = merge_step.find("name").text
        SubElement(hop, "to").text = output_step.find("name").text
        SubElement(hop, "enabled").text = "Y"

    # ----- Error Handling & Attributes -----
    SubElement(pipeline, "transform_error_handling")
    SubElement(pipeline, "attributes")

    # Format XML with indentation
    xml_str = xml.dom.minidom.parseString(tostring(pipeline, encoding="utf-8")).toprettyxml(indent="  ")
    local_pipeline_path = "./generated_pipeline.hpl"
    with open(local_pipeline_path, "w", encoding="utf-8") as f:
        f.write(xml_str)
    file_size = os.stat(local_pipeline_path).st_size
    with open(local_pipeline_path, "rb") as file_data:
        client.put_object("pipelines", pipeline_path, file_data, file_size, content_type="application/xml")

def validate_transforms(user_transforms):
    """
    Validate user-provided transforms against predefined transforms.
    """
    predefined_transforms_path = os.path.join(os.path.dirname(__file__), "transforms.json")
    try:
        with open(predefined_transforms_path, "r") as file:
            predefined_transforms = json.load(file)

        predefined_transform_names = {t["name"]: t for t in predefined_transforms["transforms"]}
        errors = []

        for idx, transform in enumerate(user_transforms):
            transform_name = transform.get("transform")
            if not transform_name or transform_name not in predefined_transform_names:
                errors.append({"index": idx, "error": "Invalid or missing transform."})
                continue

            predefined_transform = predefined_transform_names[transform_name]
            if "parameters" in transform:
                for param_name, param_details in predefined_transform["parameters"].items():
                    if param_details["required"] and param_name not in transform["parameters"]:
                        errors.append(
                            {
                                "index": idx,
                                "error": f"Missing required parameter '{param_name}' for transform '{transform_name}'.",
                            }
                        )
                    elif param_name in transform["parameters"]:
                        value = transform["parameters"][param_name]
                        if "allowed_values" in param_details and value not in param_details["allowed_values"]:
                            errors.append(
                                {
                                    "index": idx,
                                    "error": f"Invalid value '{value}' for parameter '{param_name}'. Allowed values: {param_details['allowed_values']}.",
                                }
                            )
            else:
                errors.append(
                    {
                        "index": idx,
                        "error": f"Missing 'parameters' for transform '{transform_name}'.",
                    }
                )

        return errors
    except Exception as e:
        raise Exception(f"Error loading predefined transforms: {str(e)}")
