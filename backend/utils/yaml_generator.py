import yaml
from ruamel.yaml import YAML
import io

class DataContractYamlGenerator:
    def generateDataContractYaml(self, data_contract, owner_name=None):
        terms_conditions = data_contract.terms_conditions.replace('\n', '\n  ')  # Indent multiline text

        return f"""id: {data_contract.id}
name: {data_contract.name}
description: {data_contract.description}
owner_id: {data_contract.owner_id}
owner_name: {owner_name if owner_name else 'null'}
data_product: {data_contract.data_product.name if data_contract.data_product else 'null'}
terms_conditions: |
  {terms_conditions}
creation_date: {data_contract.creation_date}
last_update: {data_contract.last_update}
schema: {self.format_json_field(data_contract.schema)}
version: {data_contract.version}
service_level_objectives: {self.format_json_field(data_contract.service_level_objectives)}
quality_attributes: {self.format_json_field(data_contract.quality_attributes)}
"""

    def format_json_field(self, json_field):
        return yaml.dump(json_field, default_flow_style=False).replace('\n', '\n  ').strip()

class DataProductYamlGenerator:
    def __init__(self):
        self.yaml = YAML()
        self.yaml.default_flow_style = False
        self.yaml.preserve_quotes = True

    def generateDataProductYaml(self, data_product, owner_name=None):
        yaml_data = {
            "id": data_product.id,
            "name": data_product.name,
            "description": data_product.description,
            "owner_id": data_product.owner_id,
            "creation_date": data_product.creation_date,
            "last_update": data_product.last_update,
            "data": data_product.data,
            "quality_metrics": data_product.quality_metrics,
            "metadata": data_product.metadata,
            "usage_guidelines": data_product.usage_guidelines,
            "input_ports": data_product.input_ports,
            "discovery_port": data_product.discovery_port,
            "consumers": data_product.consumers,
            "data_pipeline": data_product.data_pipeline,
            "audit_trail": data_product.audit_trail,
            "organization": data_product.organization,
            "team": data_product.team,
            "domain": data_product.domain,
            "team_id": data_product.team_id,
        }

        output_stream = io.StringIO()
        try:
            self.yaml.dump(yaml_data, output_stream)
            return output_stream.getvalue()
        except Exception as e:
            raise ValueError(f"Failed to generate YAML: {e}")
