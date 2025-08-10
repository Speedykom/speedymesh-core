from datetime import datetime, timezone
import os
import re
import json
import xml
import tempfile
from rest_framework import status
from rest_framework.response import Response
from minio import Minio
from utils.minio import client
from xml.etree.ElementTree import Element, SubElement, ElementTree, tostring
from pipeline.validator import check_pipeline_validity
from pipeline.models import Pipeline
import logging
logger = logging.getLogger(__name__)

def generate_hop_pipeline(user_id, name, harmonized_schema, transforms, input_paths):
    """
    Generate a Hop pipeline dynamically based on user input (transforms, harmonized schema, etc.)

    Args:
        user_id (str): Unique identifier for the user.
        name (str): Name of the new pipeline.
        harmonized_schema (dict): Harmonized schema with field names and types.
        transforms (list): List of transformation dictionaries.
        input_paths (dict): Dictionary containing the paths for each DAG's input files.

    Returns:
        Response: API response indicating success or failure.
    """

    # Validate schema
    schema_errors = validate_harmonized_schema(harmonized_schema, transforms)
    if schema_errors:
        logger.error(f"Validation errors in harmonized schema: {schema_errors}")
        return Response(
            {"status": "Fail", "message": "Invalid harmonized schema.", "errors": schema_errors},
            status=status.HTTP_400_BAD_REQUEST
        )

    permitted_characters_regex = re.compile(r"^[a-zA-Z0-9_-]+$")
    if not permitted_characters_regex.search(name):
        logger.error("Pipeline name contains unpermitted characters")
        return Response(
            {"status": "Fail", "message": "Pipeline name contains unpermitted characters"},
            status=status.HTTP_400_BAD_REQUEST
        )

    validation_errors = validate_transforms(transforms)
    if validation_errors:
        logger.error(f"Invalid transforms, errors: {validation_errors}")
        return Response(
            {"status": "Fail", "message": "Invalid transforms.", "errors": validation_errors},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        new_pipeline_path = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        create_hop_pipeline(new_pipeline_path, harmonized_schema, transforms, input_paths, name)
        
        # Check pipeline validity
        valid_pipeline, check_text = check_pipeline_validity(name, user_id)
        
        # Create pipeline record in PostgreSQL
        Pipeline.objects.create(
            owner_id=user_id,
            name=name,
            minio_path=new_pipeline_path,
            check_status="success" if valid_pipeline else "failed",
            check_text=check_text,
            created=datetime.now(datetime.timezone.utc)
        )

        return Response(
            {"status": "success", "message": f"Pipeline {name} created successfully."},
            status=status.HTTP_200_OK
        )
    except Exception as e:
        logger.error(f"Exception in generate_hop_pipeline: {str(e)}", exc_info=True)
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

    # ----- Notepads -----
    notepads = SubElement(pipeline, "notepads")

    # First notepad
    notepad1 = SubElement(notepads, "notepad")
    SubElement(notepad1, "backgroundcolorblue").text = "251"
    SubElement(notepad1, "backgroundcolorgreen").text = "232"
    SubElement(notepad1, "backgroundcolorred").text = "201"
    SubElement(notepad1, "bordercolorblue").text = "90"
    SubElement(notepad1, "bordercolorgreen").text = "58"
    SubElement(notepad1, "bordercolorred").text = "14"
    SubElement(notepad1, "fontbold").text = "N"
    SubElement(notepad1, "fontcolorblue").text = "90"
    SubElement(notepad1, "fontcolorgreen").text = "58"
    SubElement(notepad1, "fontcolorred").text = "14"
    SubElement(notepad1, "fontitalic").text = "N"
    SubElement(notepad1, "fontname").text = ".AppleSystemUIFont"
    SubElement(notepad1, "fontsize").text = "13"
    SubElement(notepad1, "height").text = "82"
    SubElement(notepad1, "xloc").text = "0"
    SubElement(notepad1, "yloc").text = "352"
    SubElement(notepad1, "note").text = "Please open Get file names, head\nto edit, and specify the path to your\nparquet file, you should repeat this\nprocess for both the upper and lower trails"
    SubElement(notepad1, "width").text = "325"

    # Second notepad
    notepad2 = SubElement(notepads, "notepad")
    SubElement(notepad2, "backgroundcolorblue").text = "251"
    SubElement(notepad2, "backgroundcolorgreen").text = "232"
    SubElement(notepad2, "backgroundcolorred").text = "201"
    SubElement(notepad2, "bordercolorblue").text = "90"
    SubElement(notepad2, "bordercolorgreen").text = "58"
    SubElement(notepad2, "bordercolorred").text = "14"
    SubElement(notepad2, "fontbold").text = "N"
    SubElement(notepad2, "fontcolorblue").text = "90"
    SubElement(notepad2, "fontcolorgreen").text = "58"
    SubElement(notepad2, "fontcolorred").text = "14"
    SubElement(notepad2, "fontitalic").text = "N"
    SubElement(notepad2, "fontname").text = ".AppleSystemUIFont"
    SubElement(notepad2, "fontsize").text = "13"
    SubElement(notepad2, "height").text = "82"
    SubElement(notepad2, "xloc").text = "640"
    SubElement(notepad2, "yloc").text = "352"
    SubElement(notepad2, "note").text = "Use this transform to sort data ascending\nor descending. This transform is mandatory\nwhen trying to merge join different data\nfrom different sources."
    SubElement(notepad2, "width").text = "337"

    # Third notepad (mandatory note)
    notepad3 = SubElement(notepads, "notepad")
    SubElement(notepad3, "backgroundcolorblue").text = "90"
    SubElement(notepad3, "backgroundcolorgreen").text = "98"
    SubElement(notepad3, "backgroundcolorred").text = "188"
    SubElement(notepad3, "bordercolorblue").text = "90"
    SubElement(notepad3, "bordercolorgreen").text = "58"
    SubElement(notepad3, "bordercolorred").text = "14"
    SubElement(notepad3, "fontbold").text = "N"
    SubElement(notepad3, "fontcolorblue").text = "90"
    SubElement(notepad3, "fontcolorgreen").text = "58"
    SubElement(notepad3, "fontcolorred").text = "14"
    SubElement(notepad3, "fontitalic").text = "N"
    SubElement(notepad3, "fontname").text = ".AppleSystemUIFont"
    SubElement(notepad3, "fontsize").text = "13"
    SubElement(notepad3, "height").text = "154"
    SubElement(notepad3, "xloc").text = "1216"
    SubElement(notepad3, "yloc").text = "480"
    SubElement(notepad3, "note").text = "This is a mandatory transform! Please do not remove.\nOnly add the fields you want to process.\n\nSee the example fields provided for you when\nclick on edit transform\n\nTarget fields don't accept white spaces or\nspecefic characters"
    SubElement(notepad3, "width").text = "410"

    # ----- Transforms -----
    transform_steps = []
    y_position = 240
    y_increment = 256

    # 1. Get File Names and Parquet Input for each data product
    input_steps = []
    for i, (source, path) in enumerate(minio_paths.items()):
        # Get File Names step
        get_files_step = SubElement(pipeline, "transform")
        step_name = f"Get file names {i+1}" if i > 0 else "Get file names"
        SubElement(get_files_step, "name").text = step_name
        SubElement(get_files_step, "type").text = "GetFileNames"
        SubElement(get_files_step, "description")
        SubElement(get_files_step, "distribute").text = "Y"
        SubElement(get_files_step, "copies").text = "1"

        partitioning = SubElement(get_files_step, "partitioning")
        SubElement(partitioning, "method").text = "none"

        # File configuration
        file_elem = SubElement(get_files_step, "file")
        SubElement(file_elem, "name").text = path
        SubElement(file_elem, "exclude_filemask")
        SubElement(file_elem, "file_required").text = "N"
        SubElement(file_elem, "filemask")
        SubElement(file_elem, "include_subfolders").text = "N"

        # Filter configuration
        filter_elem = SubElement(get_files_step, "filter")
        SubElement(filter_elem, "filterfiletype").text = "all_files"

        SubElement(get_files_step, "doNotFailIfNoFile").text = "N"
        SubElement(get_files_step, "dynamic_include_subfolders").text = "N"
        SubElement(get_files_step, "exclude_wildcard_Field")
        SubElement(get_files_step, "filefield").text = "N"
        SubElement(get_files_step, "filename_Field")
        SubElement(get_files_step, "isaddresult").text = "Y"
        SubElement(get_files_step, "limit").text = "0"
        SubElement(get_files_step, "raiseAnExceptionIfNoFile").text = "N"
        SubElement(get_files_step, "rownum").text = "N"
        SubElement(get_files_step, "rownum_field")
        SubElement(get_files_step, "wildcard_Field")

        gui = SubElement(get_files_step, "GUI")
        SubElement(gui, "xloc").text = "144"
        SubElement(gui, "yloc").text = str(y_position)
        transform_steps.append(get_files_step)

        # Parquet Input step
        parquet_input_step = SubElement(pipeline, "transform")
        SubElement(parquet_input_step, "name").text = f"Parquet File Input {i+1}" if i > 0 else "Parquet File Input"
        SubElement(parquet_input_step, "type").text = "ParquetFileInput"
        SubElement(parquet_input_step, "description")
        SubElement(parquet_input_step, "distribute").text = "Y"
        SubElement(parquet_input_step, "copies").text = "1"

        fields = SubElement(parquet_input_step, "fields")
        for field in harmonized_schema["fields"]:
            field_elem = SubElement(fields, "field")
            SubElement(field_elem, "source_field").text = field["name"]
            SubElement(field_elem, "target_field").text = field["name"]
            SubElement(field_elem, "target_type").text = field["type"]

        SubElement(parquet_input_step, "filename_field").text = "filename"

        gui = SubElement(parquet_input_step, "GUI")
        SubElement(gui, "xloc").text = "400"
        SubElement(gui, "yloc").text = str(y_position)
        transform_steps.append(parquet_input_step)
        input_steps.append(parquet_input_step)

        # Sort step
        sort_step = SubElement(pipeline, "transform")
        SubElement(sort_step, "name").text = f"Sort by value descending {i+1}" if i > 0 else "Sort by value descending"
        SubElement(sort_step, "type").text = "SortRows"
        SubElement(sort_step, "description")
        SubElement(sort_step, "distribute").text = "Y"
        SubElement(sort_step, "copies").text = "1"

        fields = SubElement(sort_step, "fields")
        for field in harmonized_schema["fields"]:
            field_elem = SubElement(fields, "field")
            SubElement(field_elem, "name").text = field["name"]
            SubElement(field_elem, "ascending").text = "Y"
            SubElement(field_elem, "case_sensitive").text = "N"
            SubElement(field_elem, "collator_enabled").text = "N"

        SubElement(sort_step, "directory").text = "${java.io.tmpdir}"
        SubElement(sort_step, "sort_prefix").text = "srt"
        SubElement(sort_step, "sort_size").text = "1000000"

        gui = SubElement(sort_step, "GUI")
        SubElement(gui, "xloc").text = "736"
        SubElement(gui, "yloc").text = str(y_position)
        transform_steps.append(sort_step)

        y_position += y_increment

    # 2. Merge Join Step
    merge_step = SubElement(pipeline, "transform")
    SubElement(merge_step, "name").text = "Merge join"
    SubElement(merge_step, "type").text = "MergeJoin"
    SubElement(merge_step, "description")
    SubElement(merge_step, "distribute").text = "Y"
    SubElement(merge_step, "copies").text = "1"
    SubElement(merge_step, "join_type").text = "INNER"

    keys_1 = SubElement(merge_step, "keys_1")
    keys_2 = SubElement(merge_step, "keys_2")
    for field in harmonized_schema["fields"]:
        SubElement(keys_1, "key").text = field["name"]
        SubElement(keys_2, "key").text = field["name"]

    SubElement(merge_step, "transform1").text = "Sort by value descending"
    if len(minio_paths) > 1:
        SubElement(merge_step, "transform2").text = "Sort by value descending 2"

    gui = SubElement(merge_step, "GUI")
    SubElement(gui, "xloc").text = "1136"
    SubElement(gui, "yloc").text = "384"
    transform_steps.append(merge_step)

    # 3. Output Step
    output_step = SubElement(pipeline, "transform")
    SubElement(output_step, "name").text = "Write data to parquet file"
    SubElement(output_step, "type").text = "ParquetFileOutput"
    SubElement(output_step, "description")
    SubElement(output_step, "distribute").text = "Y"
    SubElement(output_step, "copies").text = "1"

    SubElement(output_step, "compression_codec").text = "UNCOMPRESSED"
    SubElement(output_step, "data_page_size").text = "1048576"
    SubElement(output_step, "dictionary_page_size").text = "1048576"

    fields = SubElement(output_step, "fields")
    for field in harmonized_schema["fields"]:
        field_elem = SubElement(fields, "field")
        SubElement(field_elem, "source_field").text = field["name"]
        SubElement(field_elem, "target_field").text = field["name"]

    SubElement(output_step, "filename_base").text = "filename"
    SubElement(output_step, "filename_ext").text = "parquet"
    SubElement(output_step, "filename_include_copy").text = "N"
    SubElement(output_step, "filename_include_date").text = "N"
    SubElement(output_step, "filename_include_datetime").text = "N"
    SubElement(output_step, "filename_include_split").text = "N"
    SubElement(output_step, "filename_include_time").text = "N"
    SubElement(output_step, "filename_create_parent_folders").text = "Y"
    SubElement(output_step, "row_group_size").text = "20000"

    gui = SubElement(output_step, "GUI")
    SubElement(gui, "xloc").text = "1408"
    SubElement(gui, "yloc").text = "384"
    transform_steps.append(output_step)

    # ----- Hops -----
    order = SubElement(pipeline, "order")

    # Connect Get File Names -> Parquet Input
    for i in range(len(minio_paths)):
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = f"Get file names {i+1}" if i > 0 else "Get file names"
        SubElement(hop, "to").text = f"Parquet File Input {i+1}" if i > 0 else "Parquet File Input"
        SubElement(hop, "enabled").text = "Y"

    # Connect Parquet Input -> Sort
    for i in range(len(minio_paths)):
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = f"Parquet File Input {i+1}" if i > 0 else "Parquet File Input"
        SubElement(hop, "to").text = f"Sort by value descending {i+1}" if i > 0 else "Sort by value descending"
        SubElement(hop, "enabled").text = "Y"

    # Connect Sort -> Merge Join
    for i in range(len(minio_paths)):
        hop = SubElement(order, "hop")
        SubElement(hop, "from").text = f"Sort by value descending {i+1}" if i > 0 else "Sort by value descending"
        SubElement(hop, "to").text = "Merge join"
        SubElement(hop, "enabled").text = "Y"

    # Connect Merge Join -> Output
    hop = SubElement(order, "hop")
    SubElement(hop, "from").text = "Merge join"
    SubElement(hop, "to").text = "Write data to parquet file"
    SubElement(hop, "enabled").text = "Y"

    # ----- Error Handling & Attributes -----
    SubElement(pipeline, "transform_error_handling")
    SubElement(pipeline, "attributes")

    # Format XML with indentation
    xml_str = xml.dom.minidom.parseString(tostring(pipeline, encoding="utf-8")).toprettyxml(indent="  ")
    fd, local_pipeline_path = tempfile.mkstemp(suffix=".hpl")
    try:
        with os.fdopen(fd, 'w', encoding="utf-8") as tmp_file:
            tmp_file.write(xml_str)
        file_size = os.stat(local_pipeline_path).st_size
        with open(local_pipeline_path, "rb") as file_data:
            client.put_object("pipelines", pipeline_path, file_data, file_size, content_type="application/xml")
    finally:
        os.remove(local_pipeline_path)

def generate_lightweight_hop_pipeline(user_id, name, data_contract, input_paths):
    """
    Generate a simplified Hop pipeline for lightweight data products with minimal inputs.
    
    Args:
        user_id (str): Unique identifier for the user.
        name (str): Name of the new pipeline.
        data_contract (dict): Minimal data contract with schema information.
        input_paths (dict): Dictionary containing the paths for input files.
    
    Returns:
        Response: API response indicating success or failure.
    """
    # Validate minimal pipeline requirements
    is_valid, validation_errors = validate_lightweight_pipeline(data_contract, input_paths)
    if not is_valid:
        return Response(
            {"status": "Fail", "message": "Invalid lightweight pipeline configuration", "errors": validation_errors},
            status=status.HTTP_400_BAD_REQUEST
        )
    permitted_characters_regex = re.compile(r"^[a-zA-Z0-9_-]+$")
    if not permitted_characters_regex.search(name):
        return Response(
            {"status": "Fail", "message": "Pipeline name contains unpermitted characters"},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if pipeline exists in PostgreSQL
    if Pipeline.objects.filter(owner_id=user_id, name=name).exists():
        return Response(
            {
                "status": "Fail",
                "message": f"A pipeline with the name '{name}' already exists.",
            },
            status=status.HTTP_409_CONFLICT,
        )
    
    try:
        # Extract schema from data contract
        schema = data_contract.get("schema", {})
        if not schema or not isinstance(schema, dict) or "fields" not in schema:
            return Response(
                {"status": "Fail", "message": "Invalid or missing schema in data contract"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create a simplified set of transforms based on the schema
        simplified_transforms = []
        for field_name, field_info in schema.get("fields", {}).items():
            field_type = field_info.get("type", "string")
            # Add a simple passthrough transform for each field
            simplified_transforms.append({
                "transform": "passthrough",
                "parameters": {
                    "source_field": field_name,
                    "target_field": field_name,
                    "type": field_type
                }
            })
        
        # Create the pipeline with simplified transforms
        new_pipeline_path = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        create_hop_pipeline(new_pipeline_path, schema, simplified_transforms, input_paths, name)
        
        # Check pipeline validity
        valid_pipeline, check_text = check_pipeline_validity(name, user_id)
        
        # Create pipeline record in PostgreSQL
        Pipeline.objects.create(
            owner_id=user_id,
            name=name,
            minio_path=new_pipeline_path,
            check_status="success" if valid_pipeline else "failed",
            check_text=check_text,
            created=datetime.utcnow(),
            is_lightweight=True  # Mark as lightweight pipeline
        )

        return Response(
            {"status": "success", "message": f"Lightweight pipeline {name} created successfully."},
            status=status.HTTP_200_OK
        )
    except Exception as e:
        return Response(
            {"status": "Fail", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

def validate_lightweight_pipeline(data_contract, input_paths):
    """
    Validate that the minimal requirements for a lightweight pipeline are met.
    
    Args:
        data_contract (dict): The data contract with schema information.
        input_paths (dict): Dictionary containing the paths for input files.
    
    Returns:
        tuple: (is_valid, error_messages) where is_valid is a boolean and error_messages is a list of error messages.
    """
    errors = []
    
    # Check if data contract has a schema
    if not data_contract or not isinstance(data_contract, dict):
        errors.append("Data contract is missing or invalid.")
        return False, errors
    
    # Check if schema exists and has fields
    schema = data_contract.get("schema", {})
    if not schema or not isinstance(schema, dict):
        errors.append("Schema is missing or invalid in data contract.")
        return False, errors
    
    fields = schema.get("fields", {})
    if not fields or not isinstance(fields, dict) or len(fields) == 0:
        errors.append("No fields defined in schema.")
        return False, errors
    
    # Check if input paths are provided
    if not input_paths or not isinstance(input_paths, dict) or len(input_paths) == 0:
        errors.append("No input paths provided for pipeline.")
        return False, errors
    
    # Validate field types
    for field_name, field_info in fields.items():
        if not isinstance(field_info, dict):
            errors.append(f"Field '{field_name}' has invalid format.")
            continue
        
        field_type = field_info.get("type", "").lower()
        if not field_type:
            errors.append(f"Field '{field_name}' is missing a type.")
        elif field_type not in ["string", "integer", "float", "boolean", "date", "timestamp"]:
            errors.append(f"Field '{field_name}' has unsupported type '{field_type}'.")
    
    return len(errors) == 0, errors

def generate_lightweight_hop_pipeline(user_id, name, data_contract, input_paths):
    """
    Generate a simplified Hop pipeline for lightweight data products with minimal inputs.
    
    Args:
        user_id (str): Unique identifier for the user.
        name (str): Name of the new pipeline.
        data_contract (dict): Minimal data contract with schema information.
        input_paths (dict): Dictionary containing the paths for input files.
    
    Returns:
        Response: API response indicating success or failure.
    """
    # Validate minimal pipeline requirements
    is_valid, validation_errors = validate_lightweight_pipeline(data_contract, input_paths)
    if not is_valid:
        return Response(
            {"status": "Fail", "message": "Invalid lightweight pipeline configuration", "errors": validation_errors},
            status=status.HTTP_400_BAD_REQUEST
        )
    permitted_characters_regex = re.compile(r"^[a-zA-Z0-9_-]+$")
    if not permitted_characters_regex.search(name):
        return Response(
            {"status": "Fail", "message": "Pipeline name contains unpermitted characters"},
            status=status.HTTP_400_BAD_REQUEST
        )

    # Check if pipeline exists in PostgreSQL
    if Pipeline.objects.filter(owner_id=user_id, name=name).exists():
        return Response(
            {
                "status": "Fail",
                "message": f"A pipeline with the name '{name}' already exists.",
            },
            status=status.HTTP_409_CONFLICT,
        )
    
    try:
        # Extract schema from data contract
        schema = data_contract.get("schema", {})
        if not schema or not isinstance(schema, dict) or "fields" not in schema:
            return Response(
                {"status": "Fail", "message": "Invalid or missing schema in data contract"},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create a simplified set of transforms based on the schema
        simplified_transforms = []
        for field_name, field_info in schema.get("fields", {}).items():
            field_type = field_info.get("type", "string")
            # Add a simple passthrough transform for each field
            simplified_transforms.append({
                "transform": "passthrough",
                "parameters": {
                    "source_field": field_name,
                    "target_field": field_name,
                    "type": field_type
                }
            })
        
        # Create the pipeline with simplified transforms
        new_pipeline_path = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        create_hop_pipeline(new_pipeline_path, schema, simplified_transforms, input_paths, name)
        
        # Check pipeline validity
        valid_pipeline, check_text = check_pipeline_validity(name, user_id)
        
        # Create pipeline record in PostgreSQL
        Pipeline.objects.create(
            owner_id=user_id,
            name=name,
            minio_path=new_pipeline_path,
            check_status="success" if valid_pipeline else "failed",
            check_text=check_text,
            created=datetime.utcnow(),
            is_lightweight=True  # Mark as lightweight pipeline
        )

        return Response(
            {"status": "success", "message": f"Lightweight pipeline {name} created successfully."},
            status=status.HTTP_200_OK
        )
    except Exception as e:
        return Response(
            {"status": "Fail", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

def validate_lightweight_pipeline(data_contract, input_paths):
    """
    Validate that the minimal requirements for a lightweight pipeline are met.
    
    Args:
        data_contract (dict): The data contract with schema information.
        input_paths (dict): Dictionary containing the paths for input files.
    
    Returns:
        tuple: (is_valid, error_messages) where is_valid is a boolean and error_messages is a list of error messages.
    """
    errors = []
    
    # Check if data contract has a schema
    if not data_contract or not isinstance(data_contract, dict):
        errors.append("Data contract is missing or invalid.")
        return False, errors
    
    # Check if schema exists and has fields
    schema = data_contract.get("schema", {})
    if not schema or not isinstance(schema, dict):
        errors.append("Schema is missing or invalid in data contract.")
        return False, errors
    
    fields = schema.get("fields", {})
    if not fields or not isinstance(fields, dict) or len(fields) == 0:
        errors.append("No fields defined in schema.")
        return False, errors
    
    # Check if input paths are provided
    if not input_paths or not isinstance(input_paths, dict) or len(input_paths) == 0:
        errors.append("No input paths provided for pipeline.")
        return False, errors
    
    # Validate field types
    for field_name, field_info in fields.items():
        if not isinstance(field_info, dict):
            errors.append(f"Field '{field_name}' has invalid format.")
            continue
        
        field_type = field_info.get("type", "").lower()
        if not field_type:
            errors.append(f"Field '{field_name}' is missing a type.")
        elif field_type not in ["string", "integer", "float", "boolean", "date", "timestamp"]:
            errors.append(f"Field '{field_name}' has unsupported type '{field_type}'.")
    
    return len(errors) == 0, errors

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
