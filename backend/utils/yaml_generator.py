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
        def validate_json_field(field, default_value=None):
            if isinstance(field, (dict, list)):
                return field
            return default_value

        yaml_data = {
            "id": str(data_product.id),
            "name": data_product.name,
            "description": data_product.description,
            "owner_id": str(data_product.owner_id),
            "creation_date": data_product.creation_date.isoformat(),
            "last_update": data_product.last_update.isoformat(),
            "data": validate_json_field(
                data_product.data, default_value=[]
            ),
            "quality_metrics": validate_json_field(
                data_product.quality_metrics, default_value={}
            ),
            "metadata": validate_json_field(
                data_product.metadata, default_value={}
            ),
            "usage_guidelines": data_product.usage_guidelines,
            "input_ports": validate_json_field(
                data_product.input_ports, default_value=[]
            ),
            "discovery_port": validate_json_field(
                data_product.discovery_port, default_value={}
            ),
            "consumers": data_product.consumers,
            "data_pipeline": data_product.data_pipeline,
            "audit_trail": data_product.audit_trail,
            "organization": data_product.organization,
            "team": data_product.team,
            "domain": data_product.domain,
            "team_id": data_product.team_id,
            "access_type": data_product.access_type,
        }

        output_stream = io.StringIO()
        try:
            self.yaml.dump(yaml_data, output_stream)
            return output_stream.getvalue()
        except Exception as e:
            raise ValueError(f"Failed to generate YAML: {e}")
