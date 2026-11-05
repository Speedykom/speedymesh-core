"""The ODPS output port of a data product, built from its data contract link instead of being stored."""

from data_lineage.urns import OUTPUT_PORT_NAME


def odps_output_ports(data_product, include_version=True):
    """The product's one output port, naming its data contract when it has one (ODPS v1.1 ``OutputPort``).

    The port is defined entirely by its data contract, so its ``version`` is the data contract version.
    """
    port = {"name": OUTPUT_PORT_NAME}
    version = data_product.data_contract_version
    if version is not None:
        if include_version:
            port["version"] = version.version
        port["contractId"] = str(version.data_contract_id)
    return [port]
