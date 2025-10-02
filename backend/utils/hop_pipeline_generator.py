import os
import re
import xml
import tempfile
from rest_framework import status
from rest_framework.response import Response
from utils.minio import client
from xml.etree.ElementTree import Element, SubElement, ElementTree, tostring
import logging
from xml.dom import minidom
logger = logging.getLogger(__name__)

HOP_TYPE_MAP = {
    "string": "String",
    "integer": "Integer",
    "number": "Number",
    "float": "Number",
    "double": "Number",
    "boolean": "Boolean",
    "date": "Date",
    "timestamp": "Timestamp",
}

def generate_hop_pipeline(user_id, name, input_paths=None, schema_fields=None):
    """
    Generate a Hop pipeline to merge multiple data products.

    Args:
        user_id (str): Unique identifier for the user.
        name (str): Name of the new pipeline.
        input_paths (dict): Mapping of source names to their paths.

    Returns:
        Response: API response indicating success or failure.
    """
    if not isinstance(input_paths, dict) or len(input_paths) < 2:
        return Response(
            {"status": "Fail", "message": "At least two data product paths are required."},
            status=status.HTTP_400_BAD_REQUEST
        )

    if not re.fullmatch(r"^[a-zA-Z0-9_-]+$", name):
        return Response(
            {"status": "Fail", "message": "Pipeline name contains invalid characters."},
            status=status.HTTP_400_BAD_REQUEST
        )

    try:
        pipeline_path = f"pipelines-created/{user_id}/{name}/{name}.hpl"
        create_hop_pipeline(pipeline_path, input_paths, name, schema_fields)
        
        return Response(
            {"status": "success", "message": f"Pipeline {name} created successfully."},
            status=status.HTTP_200_OK
        )
    except Exception as e:
        logger.error(f"Pipeline generation failed: {str(e)}", exc_info=True)
        return Response(
            {"status": "Fail", "message": str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )

def create_hop_pipeline(pipeline_path, minio_paths, name, schema_fields=None):
    """Create and save a Hop pipeline to merge multiple data products."""
    pipeline = Element("pipeline")

    # Add metadata & notes
    _add_pipeline_metadata(pipeline, name)

    order = SubElement(pipeline, "order")

    input_transforms = []

    for i, (source, entry) in enumerate(sorted(minio_paths.items()), 1):
        # Support both formats: value is string path OR dict {"path": "..."}
        if isinstance(entry, dict):
            path = entry.get("path")
        else:
            path = entry


        prefix = f"{i} " if i > 1 else ""
        y_pos = 100 + (i - 1) * 200

        # Build chain: GetFileNames -> ParquetFileInput
        get_files = _create_get_files_transform(
            pipeline, f"{prefix}Get file names", path, 144, y_pos
        )
        
        schema = schema_fields.get(source) if schema_fields else None
        parquet_input = _create_parquet_input(
            pipeline, f"{prefix}Parquet File Input", 400, y_pos, schema=schema
        )

        # Hop: GetFiles -> ParquetInput
        _create_hop(order, get_files, parquet_input)
        input_transforms.append(parquet_input)

    # Output
    output = _create_output(
        pipeline, "Write data to parquet file", name, 1000, 100 + (len(input_transforms) - 1) * 100
    )

    _add_notepads(pipeline, len(input_transforms))

    # No hops to the output parquet file transform; the user will connect it after configuring the merge/join transforms.

    # Save to MinIO
    _save_pipeline_to_minio(pipeline, pipeline_path)

def _add_pipeline_metadata(pipeline, name):
    """Add standard pipeline metadata."""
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

def _add_notepads(pipeline, num_inputs):
    """Add instructional notepads to the pipeline."""
    notepads = SubElement(pipeline, "notepads")

    # Calculate notepad position
    y_pos = 100 + (num_inputs * 200) + 100 
    x_pos = 400  

    notepad = SubElement(notepads, "notepad")
    _set_notepad_attributes(notepad, x_pos, y_pos, 500, 120)
    SubElement(notepad, "note").text = (
        "⚠️ Instructions:\n"
        "- Add transforms to join/merge the inputs.\n"
        "- Then connect them to the output Parquet file transform.\n"
        "- The output Parquet file transform is a mandatory step."
    )

def _set_notepad_attributes(notepad, xloc, yloc, width, height, 
                           bg_red=201, bg_green=232, bg_blue=251):
    """Helper to set common notepad attributes."""
    SubElement(notepad, "backgroundcolorred").text = str(bg_red)
    SubElement(notepad, "backgroundcolorgreen").text = str(bg_green)
    SubElement(notepad, "backgroundcolorblue").text = str(bg_blue)
    SubElement(notepad, "bordercolorred").text = "14"
    SubElement(notepad, "bordercolorgreen").text = "58"
    SubElement(notepad, "bordercolorblue").text = "90"
    SubElement(notepad, "fontbold").text = "N"
    SubElement(notepad, "fontcolorred").text = "14"
    SubElement(notepad, "fontcolorgreen").text = "58"
    SubElement(notepad, "fontcolorblue").text = "90"
    SubElement(notepad, "fontitalic").text = "N"
    SubElement(notepad, "fontname").text = ".AppleSystemUIFont"
    SubElement(notepad, "fontsize").text = "13"
    SubElement(notepad, "height").text = str(height)
    SubElement(notepad, "width").text = str(width)
    SubElement(notepad, "xloc").text = str(xloc)
    SubElement(notepad, "yloc").text = str(yloc)

def _create_get_files_transform(pipeline, name, path, xloc, yloc):
    """Create a GetFileNames transform."""
    transform = SubElement(pipeline, "transform")
    SubElement(transform, "name").text = name
    SubElement(transform, "type").text = "GetFileNames"
    SubElement(transform, "description")
    SubElement(transform, "distribute").text = "Y"
    SubElement(transform, "copies").text = "1"

    partitioning = SubElement(transform, "partitioning")
    SubElement(partitioning, "method").text = "none"
    SubElement(partitioning, "schema_name")

    file_elem = SubElement(transform, "file")
    SubElement(file_elem, "name").text = path
    SubElement(file_elem, "file_required").text = "N"
    SubElement(file_elem, "include_subfolders").text = "N"

    filter_elem = SubElement(transform, "filter")
    SubElement(filter_elem, "filterfiletype").text = "all_files"

    SubElement(transform, "doNotFailIfNoFile").text = "N"
    SubElement(transform, "dynamic_include_subfolders").text = "N"
    SubElement(transform, "filefield").text = "N"
    SubElement(transform, "isaddresult").text = "Y"
    SubElement(transform, "limit").text = "0"
    SubElement(transform, "raiseAnExceptionIfNoFile").text = "N"
    SubElement(transform, "rownum").text = "N"
    SubElement(transform, "attributes")

    gui = SubElement(transform, "GUI")
    SubElement(gui, "xloc").text = str(xloc)
    SubElement(gui, "yloc").text = str(yloc)
    
    return name

def _create_parquet_input(pipeline, name, xloc, yloc, schema=None):
    """Create a ParquetFileInput transform."""
    transform = SubElement(pipeline, "transform")
    SubElement(transform, "name").text = name
    SubElement(transform, "type").text = "ParquetFileInput"
    SubElement(transform, "description")
    SubElement(transform, "distribute").text = "Y"
    SubElement(transform, "copies").text = "1"
    partitioning = SubElement(transform, "partitioning")
    SubElement(partitioning, "method").text = "none"
    SubElement(partitioning, "schema_name")

    SubElement(transform, "accept_filenames").text = "Y"
    SubElement(transform, "filename_field").text = "filename"

    if schema:
        dims = [str(s).strip() for s in schema.get("dimensions", []) if s and str(s).strip()]
        
        if dims:
            fields_elem = SubElement(transform, "fields")
            for fname in dims:
                field_elem = SubElement(fields_elem, "field")
                SubElement(field_elem, "source_field").text = fname
                SubElement(field_elem, "target_field").text = fname
                SubElement(field_elem, "target_type").text = "String"
                SubElement(field_elem, "target_format")
                SubElement(field_elem, "target_length")
                SubElement(field_elem, "target_precision")

    SubElement(transform, "attributes")

    # GUI configuration
    gui = SubElement(transform, "GUI")
    SubElement(gui, "xloc").text = str(xloc)
    SubElement(gui, "yloc").text = str(yloc)
    return name

def _create_output(pipeline, name, pipeline_name, xloc, yloc):
    """Create a ParquetFileOutput transform."""
    transform = SubElement(pipeline, "transform")
    SubElement(transform, "name").text = name
    SubElement(transform, "type").text = "ParquetFileOutput"
    SubElement(transform, "distribute").text = "Y"
    SubElement(transform, "copies").text = "1"

    # Parquet options
    SubElement(transform, "compression_codec").text = "UNCOMPRESSED"
    SubElement(transform, "data_page_size").text = "1048576"
    SubElement(transform, "dictionary_page_size").text = "1048576"
    SubElement(transform, "row_group_size").text = "20000"

    SubElement(transform, "filename_base").text = "filename"
    SubElement(transform, "filename_ext").text = "parquet"
    SubElement(transform, "filename_include_copy").text = "N"
    SubElement(transform, "filename_include_date").text = "N"
    SubElement(transform, "filename_include_datetime").text = "N"
    SubElement(transform, "filename_include_split").text = "N"
    SubElement(transform, "filename_include_time").text = "N"
    SubElement(transform, "filename_create_parent_folders").text = "Y"


    gui = SubElement(transform, "GUI")
    SubElement(gui, "xloc").text = str(xloc)
    SubElement(gui, "yloc").text = str(yloc)
    return name


def _create_hop(order, from_name, to_name):
    """Create a hop between two transforms."""
    hop = SubElement(order, "hop")
    SubElement(hop, "from").text = from_name
    SubElement(hop, "to").text = to_name
    SubElement(hop, "enabled").text = "Y"

def _save_pipeline_to_minio(pipeline, pipeline_path):
    """Save the pipeline XML to MinIO."""
    # Format XML with proper indentation
    xml_bytes = tostring(pipeline, encoding="utf-8")
    xml_str = minidom.parseString(xml_bytes).toprettyxml(indent="  ")
    
    # Use temp file for safety
    fd, temp_path = tempfile.mkstemp(suffix=".hpl")
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            f.write(xml_str)
        
        # Upload to MinIO
        file_size = os.path.getsize(temp_path)
        with open(temp_path, 'rb') as file_data:
            client.put_object(
                "pipelines",
                pipeline_path,
                file_data,
                file_size,
                content_type="application/xml"
            )
    finally:
        os.remove(temp_path)
