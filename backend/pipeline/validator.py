import xml.etree.ElementTree as ET

from utils.minio import client

from .rules.parquet_file_output_rule import ParquetFileOutputRule


# A XML Schema validation check should be implemented in the future to ensure that the XML data is valid
def check_pipeline_validity(name, user_id=None):
    valid_pipeline = False
    check_text = "ValidationFailed"
    # Download the pipeline in /tmp
    client.fget_object("pipelines", f"/pipelines-created/{user_id}/{name}/{name}.hpl", file_path=f"/tmp/{name}.hpl")
    # Read the .hpl file
    with open(f"/tmp/{name}.hpl", "r") as file:
        xml_data = file.read()

    # Parse the XML data
    root = ET.fromstring(xml_data)
    found_parquet_transform = False
    for transform in root.iter("transform"):
        parquet_output_rule = ParquetFileOutputRule(transform)
        # Ensure to run the validation only for ParquetFileOutput transforms
        if parquet_output_rule.is_parquet_transform():
            valid_pipeline, check_text = parquet_output_rule.is_valid()
            found_parquet_transform = True
            # A merged pipeline generates the output transform without wiring it
            # to anything (the user still has to add + connect the join/merge
            # step in the Hop editor) — a config-only check can't see that, so
            # confirm the output actually has an incoming hop too.
            if valid_pipeline:
                output_name = transform.findtext("name")
                if not _has_incoming_hop(root, output_name):
                    valid_pipeline = False
                    check_text = "OutputTransformNotConnected"
        # New rules can be added here to check for other types of transforms
        ############################################
    if not found_parquet_transform:
        check_text = "MissingParquetTransform"
    return valid_pipeline, check_text


def _has_incoming_hop(root, transform_name):
    """Whether some enabled hop in <order> points `to` the given transform."""
    if not transform_name:
        return False
    order = root.find("order")
    if order is None:
        return False
    for hop in order.iter("hop"):
        if hop.findtext("to") == transform_name and hop.findtext("enabled") != "N":
            return True
    return False
