export interface Transform {
  name: string;
  description: string;
  parameters: Record<string, TransformParameter>;
}

export interface TransformParameter {
  type: string;
  required: boolean;
  description: string;
  allowed_values?: string[];
}

export const transforms: Transform[] = [
  {
    name: 'rename',
    description: 'Rename a field to a new name.',
    parameters: {
      source_field: {
        type: 'string',
        required: true,
        description: 'The original field name to be renamed.',
      },
      target_field: {
        type: 'string',
        required: true,
        description: 'The new field name after renaming.',
      },
    },
  },
  {
    name: 'convert',
    description: 'Convert a field to a specified data type.',
    parameters: {
      field: {
        type: 'string',
        required: true,
        description: 'The field name to convert.',
      },
      type: {
        type: 'string',
        required: true,
        description: 'The target data type for the field.',
        allowed_values: ['string', 'integer', 'float', 'date', 'boolean'],
      },
    },
  },
  {
    name: 'filter',
    description: 'Filter records based on a condition.',
    parameters: {
      condition: {
        type: 'string',
        required: true,
        description: "The condition to filter records (e.g., 'age > 30').",
      },
    },
  },
  {
    name: 'join',
    description: 'Join datasets based on keys.',
    parameters: {
      left_key: {
        type: 'string',
        required: true,
        description: 'The join key from the left dataset.',
      },
      right_key: {
        type: 'string',
        required: true,
        description: 'The join key from the right dataset.',
      },
      type: {
        type: 'string',
        required: true,
        description: 'The type of join to perform.',
        allowed_values: ['inner', 'left', 'right', 'outer'],
      },
    },
  },
  {
    name: 'aggregate',
    description: 'Perform aggregation (e.g., sum, average) on fields.',
    parameters: {
      field: {
        type: 'string',
        required: true,
        description: 'The field to aggregate.',
      },
      operation: {
        type: 'string',
        required: true,
        description: 'The aggregation operation to perform.',
        allowed_values: ['sum', 'avg', 'min', 'max', 'count'],
      },
      group_by: {
        type: 'array',
        required: false,
        description: 'Fields to group by before aggregation.',
      },
    },
  },
  {
    name: 'delete',
    description: 'Delete specific fields from the dataset.',
    parameters: {
      fields: {
        type: 'array',
        required: true,
        description: 'List of field names to be deleted.',
      },
    },
  },
];
