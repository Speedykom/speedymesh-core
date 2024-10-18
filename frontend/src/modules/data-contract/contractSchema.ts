const contractSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    name: { type: 'string' },
    description: { type: 'string' },
    owner_id: { type: 'string', format: 'uuid' },
    owner_name: { type: 'string' },
    terms_conditions: { type: 'string' },
    creation_date: { type: 'string', format: 'date' },
    last_update: { type: 'string', format: 'date' },
    version: { type: 'string' },
    consumers: {
      type: 'array',
      items: { type: 'string' },
    },
    data_product: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        name: { type: 'string' },
        description: { type: 'string' },
      },
      required: ['id', 'name'],
    },
    service_level_objectives: {
      type: 'object',
      properties: {
        availability: { type: 'string' },
        retention: { type: 'string' },
        latency: { type: 'string' },
        freshness: { type: 'string' },
        frequency: { type: 'string' },
        backup: { type: 'string' },
      },
    },
    quality_attributes: {
      type: 'object',
      additionalProperties: { type: 'string' },
    },
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          columnName: { type: 'string' },
          dataType: {
            type: 'string',
            enum: ['STRING', 'INTEGER', 'TIMESTAMP'],
          },
          constraints: { type: 'string' },
        },
        required: ['columnName', 'dataType'],
      },
    },
  },
  required: [
    'name',
    'owner_id',
    'owner_name',
    'terms_conditions',
    'creation_date',
    'last_update',
    'version',
    'schema',
  ],
};

export default contractSchema;
