import yaml

class DataContractYamlGenerator:
    def generateDataContractYaml(self, data_contract, owner_email=None):
        terms_conditions = data_contract.terms_conditions.replace('\n', '\n  ')  # Indent multiline text

        return f"""id: {data_contract.id}
name: {data_contract.name}
description: {data_contract.description}
owner_id: {data_contract.owner_id}
owner_email: {owner_email if owner_email else 'null'}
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
