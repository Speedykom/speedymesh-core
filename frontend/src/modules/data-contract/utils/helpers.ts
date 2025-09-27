import type {
  Property,
  QualityCheck,
  YamlSchema,
  YamlProperty,
  YamlQualityCheck,
  ConstraintValueType,
} from '../interface';

export const parseConstraintValue = (
  operator: string,
  value: ConstraintValueType
): ConstraintValueType => {
  if (operator === 'mustBeBetween' || operator === 'mustNotBeBetween') {
    if (Array.isArray(value)) {
      const [min, max] = value;
      if (
        typeof min !== 'string' ||
        typeof max !== 'string' ||
        isNaN(Number(min)) ||
        isNaN(Number(max))
      ) {
        throw new Error(
          'Invalid value format for BETWEEN operators: must be [number, number]'
        );
      }
      return [Number(min), Number(max)];
    }
    throw new Error(
      'Invalid value format for BETWEEN operators: expected array'
    );
  } else if (typeof value === 'string') {
    if (value.toLowerCase() === 'true' || value.toLowerCase() === 'false') {
      return value.toLowerCase() === 'true';
    } else if (!isNaN(Number(value))) {
      return Number(value);
    }
    return value;
  } else if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  throw new Error('Invalid value format');
};

export const transformToYamlFormat = (schema: {
  name: string;
  physicalType: string;
  properties: Property[];
  example: any[];
  quality: QualityCheck[];
}): YamlSchema => {
  const transformQualityCheck = (check: QualityCheck): YamlQualityCheck => {
    const transformed: YamlQualityCheck = {
      name: check.name,
      description: check.description,
      type: check.type.toLowerCase(),
      query: check.query,
    };

    if (check.constraints) {
      check.constraints.forEach((constraint) => {
        transformed[constraint.operator] = constraint.value;
      });
    }

    return transformed;
  };

  const transformedProperties = schema.properties.map(
    (property): YamlProperty => {
      const { constraints, quality, ...rest } = property;
      const result: YamlProperty = { ...rest };

      if (constraints) {
        constraints.forEach((constraint) => {
          const key = constraint
            .toLowerCase()
            .replace(/\s+(\w)/g, (_, letter) => letter.toUpperCase())
            .replace(/\s+/g, '');
          result[key] = true;
        });
      }

      if (quality) {
        result.quality = quality.map(transformQualityCheck);
      }

      return result;
    }
  );

  const transformedQuality = schema.quality?.map(transformQualityCheck) || [];

  return {
    ...schema,
    properties: transformedProperties,
    quality: transformedQuality,
  } as YamlSchema;
};
