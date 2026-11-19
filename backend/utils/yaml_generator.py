import io

import yaml
from ruamel.yaml import YAML

from data_product.output_ports import odps_output_ports


class IndentedDumper(yaml.Dumper):
    def increase_indent(self, flow=False, indentless=False):
        # Force indenting list items by setting indentless to False
        return super(IndentedDumper, self).increase_indent(flow, False)


class DataContractYamlGenerator:
    def generateODCSDataContractYaml(self, contract):
        # Generates ODCS-compliant YAML
        team = contract.team if isinstance(contract.team, list) else [contract.team]
        schema = contract.schema if isinstance(contract.schema, list) else [contract.schema]
        servers = contract.servers if isinstance(contract.servers, list) else [contract.servers]
        return yaml.dump(
            {
                "apiVersion": contract.api_version,
                "kind": contract.kind,
                "id": str(contract.id),
                "name": contract.name,
                "version": contract.version,
                "description": contract.description,
                "status": contract.status,
                "team": team,
                "schema": schema,
                "servers": servers,
                "customProperties": getattr(contract, "custom_properties", []),
                "contractCreatedTs": contract.contractCreatedTs.isoformat(),
            },
            sort_keys=False,
            Dumper=IndentedDumper,
            default_flow_style=False,
            allow_unicode=True,
        )


class DataProductYamlGenerator:
    def __init__(self):
        self.yaml = YAML()
        self.yaml.default_flow_style = False
        self.yaml.preserve_quotes = True

    def _as_dict(self, val, default=None):
        return val if isinstance(val, dict) else (default if default is not None else {})

    def _as_list(self, val, default=None):
        return val if isinstance(val, list) else (default if default is not None else [])

    def _omit_nulls(self, d: dict) -> dict:
        """Drop keys whose value is None; keep False/0/'' as-is."""
        return {k: v for k, v in d.items() if v is not None}

    def generateDataProductYaml(self, data_product):

        tags_list = list(data_product.tags.values_list("name", flat=True))

        yaml_data = {
            "id": str(data_product.id),
            "apiVersion": getattr(data_product, "api_version", "v1.0.0"),
            "kind": getattr(data_product, "kind", "DataProduct"),
            "name": data_product.name,
            "version": getattr(data_product, "version", "1.0.0"),
            "description": self._as_dict(getattr(data_product, "description", {}), {}),
            "productCreatedTs": data_product.creation_date.isoformat()
            if getattr(data_product, "creation_date", None)
            else None,
            "productLastUpdateTs": data_product.last_update.isoformat()
            if getattr(data_product, "last_update", None)
            else None,
            "metadata": self._as_dict(getattr(data_product, "metadata", {}), {}),
            # No version: this file is rewritten only when the product is saved, and the version moves.
            "output_ports": odps_output_ports(data_product, include_version=False),
            "input_ports": self._as_list(getattr(data_product, "input_ports", []), []),
            "consumers": getattr(data_product, "consumers", ""),
            "data_pipeline": getattr(data_product, "data_pipeline", ""),
            "organization": getattr(data_product, "organization", ""),
            "team": getattr(data_product, "team_snapshot", {}) or {},
            "domain": str(getattr(data_product, "domain", "")),
            "access_type": getattr(data_product, "access_type", ""),
            "enable_preview": bool(getattr(data_product, "enable_preview", False)),
            "tags": tags_list,
        }

        # Drop keys with value None so YAML doesn't contain `null` entries.
        yaml_data = self._omit_nulls(yaml_data)

        output_stream = io.StringIO()
        try:
            self.yaml.dump(yaml_data, output_stream)
            return output_stream.getvalue()
        except Exception as e:
            raise ValueError(f"Failed to generate YAML: {e}") from e
