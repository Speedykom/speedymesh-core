import yaml
from ruamel.yaml import YAML
import io

class IndentedDumper(yaml.Dumper):
    def increase_indent(self, flow=False, indentless=False):
        # Force indenting list items by setting indentless to False
        return super(IndentedDumper, self).increase_indent(flow, False)
class DataContractYamlGenerator:
    def generateODCSDataContractYaml(self, contract):
    #Generates ODCS-compliant YAML
        team = contract.team if isinstance(contract.team, list) else [contract.team]
        schema = contract.schema if isinstance(contract.schema, list) else [contract.schema]
        servers = contract.servers if isinstance(contract.servers, list) else [contract.servers]
        return yaml.dump({
            'apiVersion': contract.api_version,
            'kind': contract.kind,
            'id': str(contract.id),
            'name': contract.name,
            'version': contract.version,
            'description': contract.description,
            'status': contract.status,
            'team': team,
            'schema': schema,
            'servers': servers,
            'contractCreatedTs': contract.contractCreatedTs.isoformat(),
        }, sort_keys=False, Dumper=IndentedDumper, default_flow_style=False, allow_unicode=True)
    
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

        tags_list = list(data_product.tags.values_list("name", flat=True))

        yaml_data = {
            "id": str(data_product.id),
            "name": data_product.name,
            "description": data_product.description,
            "tags": tags_list,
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
