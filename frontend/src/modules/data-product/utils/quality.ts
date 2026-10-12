import type { ValidationCheck, ValidationDimension } from '../interface';

export const QUALITY_DIMENSIONS: ValidationDimension[] = [
  'schema',
  'completeness',
  'uniqueness',
  'validity',
  'freshness',
  'volume',
];

export type QualityCheckGroup = ValidationDimension | 'uncategorized';

export const groupValidationChecksByDimension = (
  checks: ValidationCheck[]
): Record<QualityCheckGroup, ValidationCheck[]> => {
  const grouped: Record<QualityCheckGroup, ValidationCheck[]> = {
    schema: [],
    completeness: [],
    uniqueness: [],
    validity: [],
    freshness: [],
    volume: [],
    uncategorized: [],
  };

  for (const check of checks) {
    const dimension =
      check.dimension && QUALITY_DIMENSIONS.includes(check.dimension)
        ? check.dimension
        : 'uncategorized';
    grouped[dimension].push(check);
  }
  return grouped;
};
