import os
import re
import json
from rest_framework import status
from rest_framework.response import Response
from minio import Minio
from utils.minio import client
from xml.etree.ElementTree import Element, SubElement, ElementTree

def generate_hop_pipeline(user_id, name, harmonized_schema, transforms, minio_paths):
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


def create_hop_pipeline(pipeline_path, harmonized_schema, transforms, minio_paths):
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

    # Stream Schema Merge transform step
    step = SubElement(pipeline, "step")
    SubElement(step, "name").text = "Merge Schemas"
    SubElement(step, "type").text = "StreamSchemaMerge"
    SubElement(step, "description").text = "Merge schemas of incoming data streams into the harmonized schema"
    fields = SubElement(step, "fields")

    # Define the fields that the merged schema should conform to
    for field in harmonized_schema["fields"]:
        field_elem = SubElement(fields, "field")
        if isinstance(field["name"], dict):
            field_elem.text = field["name"]["parameters"]["target_field"]
        else:
            field_elem.text = field["name"]
    SubElement(step, "id").text = str(step_id)
    step_id += 1

    # Transformation steps after merging the schemas
    for idx, transform in enumerate(transforms):
        step = SubElement(pipeline, "step")
        SubElement(step, "name").text = f"Step {idx + 1}: {transform['transform']}"
        SubElement(step, "type").text = "SelectValues"
        fields = SubElement(step, "fields")

        for key, value in transform["parameters"].items():
            field_elem = SubElement(fields, key)
            field_elem.text = str(value)
        step_id += 1

    # Final Output step (e.g., writing merged data to MinIO)
    step = SubElement(pipeline, "step")
    SubElement(step, "name").text = "Write Merged Data"
    SubElement(step, "type").text = "ParquetOutput"
    SubElement(step, "description").text = "Save merged data to MinIO"
    SubElement(step, "path").text = f"data-products/merge/data.parquet"  # static path to be updated
    SubElement(step, "id").text = str(step_id)
    step_id += 1

    # Save the pipeline XML to a temporary file
    tree = ElementTree(pipeline)
    local_pipeline_path = "/tmp/merged_pipeline.hpl"
    tree.write(local_pipeline_path, encoding="utf-8", xml_declaration=True)
    client.fput_object("pipelines", pipeline_path, local_pipeline_path)
    os.remove(local_pipeline_path)



def validate_harmonized_schema(harmonized_schema):
    """
    Validates the user-defined harmonized schema to ensure it has the required structure.

    Args:
        harmonized_schema (dict): The harmonized schema defined by the user.

    Returns:
        list: A list of errors, if any.
    """
    errors = []

    if not isinstance(harmonized_schema, dict):
        errors.append("The harmonized schema must be a dictionary.")
        return errors

    if "fields" not in harmonized_schema or not isinstance(harmonized_schema["fields"], list):
        errors.append("The 'fields' key is missing or not a list in the harmonized schema.")
        return errors
    existing_fields = {field["name"] for field in harmonized_schema["fields"]}

    for transform in transforms:
        if transform["action"] == "rename":
            if transform["parameters"]["source_field"] not in existing_fields:
                errors.append(f"Field '{transform['parameters']['source_field']}' does not exist for renaming.")


    for field in harmonized_schema["fields"]:
        if "name" not in field or "type" not in field:
            errors.append("Each field must have a 'name' and 'type'.")
        if not isinstance(field.get("name"), str) or not isinstance(field.get("type"), str):
            errors.append(f"Invalid field definition: {field}")

    return errors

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
