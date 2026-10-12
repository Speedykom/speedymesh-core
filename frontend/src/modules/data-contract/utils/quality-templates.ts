import type {
  Constraint,
  OdcsQualityDimension,
  PortalQualityDimension,
  QualityCheck,
  QualityCheckDraft,
  QualityCustomProperty,
  QualityRuleTemplate,
} from '../interface';

export const RULE_ID_PROPERTY = 'speedymesh.ruleId';
export const TEMPLATE_PROPERTY = 'speedymesh.template';
export const DIMENSION_PROPERTY = 'speedymesh.dimension';

export const QUALITY_RULE_TEMPLATES: QualityRuleTemplate[] = [
  'not-null-ratio',
  'unique',
  'range',
  'allowed-values',
  'freshness',
  'row-count',
  'advanced-sql',
];

const TEMPLATE_DIMENSIONS: Record<
  Exclude<QualityRuleTemplate, 'advanced-sql'>,
  { portal: PortalQualityDimension; odcs: OdcsQualityDimension }
> = {
  'not-null-ratio': { portal: 'completeness', odcs: 'completeness' },
  unique: { portal: 'uniqueness', odcs: 'uniqueness' },
  range: { portal: 'validity', odcs: 'conformity' },
  'allowed-values': { portal: 'validity', odcs: 'conformity' },
  freshness: { portal: 'freshness', odcs: 'timeliness' },
  'row-count': { portal: 'volume', odcs: 'coverage' },
};

const PROPERTY_TEMPLATES = new Set<QualityRuleTemplate>([
  'not-null-ratio',
  'unique',
  'range',
  'allowed-values',
  'freshness',
]);

export const createEmptyQualityCheckDraft = (): QualityCheckDraft => ({
  name: '',
  description: '',
  level: 'Property',
  property: '',
  type: 'SQL',
  query: '',
  constraints: [],
  template: 'not-null-ratio',
  ratioThreshold: '0.95',
  minimum: '',
  maximum: '',
  allowedValues: '',
  freshnessHours: '24',
});

export const getQualityCustomProperty = (
  customProperties: QualityCustomProperty[] | undefined,
  property: string
) => customProperties?.find((item) => item.property === property)?.value;

const setQualityCustomProperty = (
  customProperties: QualityCustomProperty[],
  property: string,
  value: QualityCustomProperty['value']
) => {
  const existing = customProperties.find((item) => item.property === property);
  if (existing) {
    existing.value = value;
  } else {
    customProperties.push({ property, value });
  }
};

const createRuleId = () => {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  throw new Error('This browser cannot create quality rule identifiers.');
};

const numberValue = (value: string, label: string) => {
  if (!value.trim()) throw new Error(`${label} is required.`);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a number.`);
  return parsed;
};

export const parseAllowedValues = (value: string): string[] =>
  value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);

const sqlLiteral = (value: string, logicalType: string) => {
  const normalizedType = logicalType.toLowerCase();
  if (normalizedType === 'string') return `'${value.replace(/'/g, "''")}'`;
  if (['integer', 'bigint'].includes(normalizedType)) {
    if (!/^-?\d+$/.test(value)) {
      throw new Error(`Allowed value "${value}" is not a ${normalizedType}.`);
    }
    return value;
  }
  if (['double', 'number', 'float', 'decimal'].includes(normalizedType)) {
    if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
      throw new Error(`Allowed value "${value}" is not a ${normalizedType}.`);
    }
    return value;
  }
  if (normalizedType === 'boolean') {
    if (!/^(?:true|false)$/i.test(value)) {
      throw new Error(`Allowed value "${value}" is not a boolean.`);
    }
    return value.toUpperCase();
  }
  return `'${value.replace(/'/g, "''")}'`;
};

const templateSql = (
  draft: QualityCheckDraft,
  propertyLogicalType?: string
): { query: string; constraints: Constraint[] } => {
  switch (draft.template) {
    case 'not-null-ratio':
      return {
        query:
          'SELECT COALESCE(COUNT({column}) * 1.0 / NULLIF(COUNT(*), 0), 1.0) FROM {table}',
        constraints: [
          {
            operator: 'mustBeGreaterOrEqualTo',
            value: numberValue(draft.ratioThreshold, 'Ratio threshold'),
          },
        ],
      };
    case 'unique':
      return {
        query: 'SELECT COUNT({column}) - COUNT(DISTINCT {column}) FROM {table}',
        constraints: [{ operator: 'mustBe', value: 0 }],
      };
    case 'range': {
      const minimum = numberValue(draft.minimum, 'Minimum');
      const maximum = numberValue(draft.maximum, 'Maximum');
      return {
        query: `SELECT COUNT(*) FROM {table} WHERE {column} < ${minimum} OR {column} > ${maximum}`,
        constraints: [{ operator: 'mustBe', value: 0 }],
      };
    }
    case 'allowed-values': {
      const values = parseAllowedValues(draft.allowedValues);
      if (!values.length)
        throw new Error('At least one allowed value is required.');
      if (!propertyLogicalType)
        throw new Error('The property logical type is required.');
      return {
        query: `SELECT COUNT(*) FROM {table} WHERE {column} IS NOT NULL AND {column} NOT IN (${values
          .map((value) => sqlLiteral(value, propertyLogicalType))
          .join(', ')})`,
        constraints: [{ operator: 'mustBe', value: 0 }],
      };
    }
    case 'freshness':
      return {
        query:
          "SELECT (EXTRACT(EPOCH FROM CURRENT_TIMESTAMP) - EXTRACT(EPOCH FROM (MAX({column}) AT TIME ZONE 'UTC'))) / 3600.0 FROM {table}",
        constraints: [
          {
            operator: 'mustBeLessOrEqualTo',
            value: numberValue(draft.freshnessHours, 'Freshness SLA'),
          },
        ],
      };
    case 'row-count':
      return {
        query: 'SELECT COUNT(*) FROM {table}',
        constraints: [
          {
            operator: 'mustBeBetween',
            value: [
              numberValue(draft.minimum, 'Minimum'),
              numberValue(draft.maximum, 'Maximum'),
            ],
          },
        ],
      };
    case 'advanced-sql':
      return { query: draft.query, constraints: draft.constraints };
  }
};

export const buildQualityCheck = (
  draft: QualityCheckDraft,
  newRuleId?: string,
  propertyLogicalType?: string
): QualityCheck => {
  const generated = templateSql(draft, propertyLogicalType);
  const customProperties = (draft.customProperties ?? []).map((item) => ({
    ...item,
  }));
  if (!getQualityCustomProperty(customProperties, RULE_ID_PROPERTY)) {
    setQualityCustomProperty(
      customProperties,
      RULE_ID_PROPERTY,
      newRuleId ?? createRuleId()
    );
  }

  const check: QualityCheck = {
    ...(draft.preservedFields ?? {}),
    name: draft.name.trim(),
    description: draft.description.trim(),
    level:
      draft.template === 'advanced-sql'
        ? draft.level
        : PROPERTY_TEMPLATES.has(draft.template)
          ? 'Property'
          : 'Object',
    type: 'SQL',
    query: generated.query,
    constraints: generated.constraints,
    customProperties,
  };

  if (check.level === 'Property') check.property = draft.property;

  if (draft.template === 'advanced-sql') {
    if (draft.dimension) check.dimension = draft.dimension;
    return check;
  }

  const dimensions = TEMPLATE_DIMENSIONS[draft.template];
  check.dimension = dimensions.odcs;
  setQualityCustomProperty(customProperties, TEMPLATE_PROPERTY, draft.template);
  setQualityCustomProperty(
    customProperties,
    DIMENSION_PROPERTY,
    dimensions.portal
  );
  return check;
};

const constraintValue = (check: QualityCheck, operator: string) =>
  check.constraints?.find((constraint) => constraint.operator === operator)
    ?.value;

const parseRange = (query: string) => {
  const match = query.match(
    /\{column\}\s*<\s*(-?(?:\d+\.?\d*|\.\d+))\s+OR\s+\{column\}\s*>\s*(-?(?:\d+\.?\d*|\.\d+))/i
  );
  return match ? { minimum: match[1], maximum: match[2] } : null;
};

const parseAllowedValueList = (query: string) => {
  const match = query.match(/NOT\s+IN\s*\((.*)\)\s*$/i);
  if (!match) return '';
  return match[1]
    .split(/\s*,\s*/)
    .map((item) => {
      const trimmed = item.trim();
      return trimmed.startsWith("'") && trimmed.endsWith("'")
        ? trimmed.slice(1, -1).replace(/''/g, "'")
        : trimmed;
    })
    .join(', ');
};

export const qualityCheckToDraft = (
  check: QualityCheck,
  level: 'Object' | 'Property',
  property?: string
): QualityCheckDraft => {
  const editableFields = new Set([
    'name',
    'description',
    'level',
    'property',
    'type',
    'query',
    'constraints',
    'customProperties',
    'dimension',
  ]);
  const preservedFields = Object.fromEntries(
    Object.entries(check).filter(([key]) => !editableFields.has(key))
  );
  const metadataTemplate = getQualityCustomProperty(
    check.customProperties,
    TEMPLATE_PROPERTY
  );
  const template = QUALITY_RULE_TEMPLATES.includes(
    metadataTemplate as QualityRuleTemplate
  )
    ? (metadataTemplate as QualityRuleTemplate)
    : 'advanced-sql';
  const range = parseRange(check.query);
  const between = constraintValue(check, 'mustBeBetween');
  const bounds = Array.isArray(between) ? between : [];

  return {
    ...createEmptyQualityCheckDraft(),
    name: check.name,
    description: check.description,
    level,
    property,
    type: check.type,
    query: check.query,
    constraints: check.constraints ?? [],
    customProperties: check.customProperties?.map((item) => ({ ...item })),
    dimension: check.dimension,
    preservedFields,
    template,
    ratioThreshold: String(
      constraintValue(check, 'mustBeGreaterOrEqualTo') ?? '0.95'
    ),
    minimum: String(range?.minimum ?? bounds[0] ?? ''),
    maximum: String(range?.maximum ?? bounds[1] ?? ''),
    allowedValues: parseAllowedValueList(check.query),
    freshnessHours: String(
      constraintValue(check, 'mustBeLessOrEqualTo') ?? '24'
    ),
  };
};

export const isQualityCheckDraftValid = (draft: QualityCheckDraft) => {
  if (!draft.name.trim() || !draft.description.trim()) return false;
  if (draft.template === 'advanced-sql') {
    return Boolean(
      draft.level &&
        draft.type &&
        draft.query.trim() &&
        (draft.level !== 'Property' || draft.property)
    );
  }
  if (PROPERTY_TEMPLATES.has(draft.template) && !draft.property) return false;

  switch (draft.template) {
    case 'not-null-ratio': {
      if (!draft.ratioThreshold.trim()) return false;
      const ratio = Number(draft.ratioThreshold);
      return Number.isFinite(ratio) && ratio >= 0 && ratio <= 1;
    }
    case 'range': {
      if (!draft.minimum.trim() || !draft.maximum.trim()) return false;
      const minimum = Number(draft.minimum);
      const maximum = Number(draft.maximum);
      return (
        Number.isFinite(minimum) &&
        Number.isFinite(maximum) &&
        minimum <= maximum
      );
    }
    case 'row-count': {
      if (!draft.minimum.trim() || !draft.maximum.trim()) return false;
      const minimum = Number(draft.minimum);
      const maximum = Number(draft.maximum);
      return (
        Number.isFinite(minimum) &&
        Number.isFinite(maximum) &&
        minimum >= 0 &&
        minimum <= maximum
      );
    }
    case 'allowed-values':
      return parseAllowedValues(draft.allowedValues).length > 0;
    case 'freshness':
      return Number(draft.freshnessHours) > 0;
    case 'unique':
      return true;
  }
};
