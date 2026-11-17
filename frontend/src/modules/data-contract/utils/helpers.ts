import type { TFunction } from 'i18next';
import type {
  DataContract,
  Property,
  QualityCheck,
  YamlSchema,
  YamlProperty,
  YamlQualityCheck,
  ConstraintValueType,
  ImportWarningItem,
} from '../interface';

export type AgentAccess = 'allowed' | 'denied';

const AGENT_ACCESS_PROPERTY = 'speedymesh.agentAccess';

// Mirrors the backend (data_contract/agent_access.py): a list it would reject,
// such as duplicate names, extra keys or an agent value other than "allowed"
// or "denied", means no agent access. The portal must never show Allowed for
// a contract the backend treats as denied.
const isValidCustomProperties = (customProperties: unknown): boolean => {
  if (!Array.isArray(customProperties)) return false;
  const names = new Set<string>();
  for (const item of customProperties) {
    if (typeof item !== 'object' || item === null) return false;
    const keys = Object.keys(item);
    if (
      keys.length !== 2 ||
      !keys.includes('property') ||
      !keys.includes('value')
    )
      return false;
    const { property, value } = item as { property: unknown; value: unknown };
    if (typeof property !== 'string' || !property.trim() || names.has(property))
      return false;
    names.add(property);
    if (
      property === AGENT_ACCESS_PROPERTY &&
      value !== 'allowed' &&
      value !== 'denied'
    )
      return false;
  }
  return true;
};

export const getAgentAccess = (
  customProperties: DataContract['customProperties']
): AgentAccess =>
  isValidCustomProperties(customProperties) &&
  customProperties?.find(({ property }) => property === AGENT_ACCESS_PROPERTY)
    ?.value === 'allowed'
    ? 'allowed'
    : 'denied';

export const setAgentAccess = (
  customProperties: DataContract['customProperties'],
  value: AgentAccess
): NonNullable<DataContract['customProperties']> => [
  ...(Array.isArray(customProperties) ? customProperties : []).filter(
    ({ property }) => property !== AGENT_ACCESS_PROPERTY
  ),
  { property: AGENT_ACCESS_PROPERTY, value },
];

// The entries a new data contract is saved with. Where the agent access choice
// is not offered (the mcp module is off), a new contract never grants it, even
// from a draft saved while it was offered (SPEED-2047). `offered` is passed in
// rather than read here, so this file stays free of the '@/' alias its node
// standalone callers load it without.
export const agentAccessForNewContract = (
  customProperties: DataContract['customProperties'],
  offered: boolean
): NonNullable<DataContract['customProperties']> =>
  setAgentAccess(
    customProperties,
    offered ? getAgentAccess(customProperties) : 'denied'
  );

// The entries to save when the agent access choice changes on a stored data
// contract. Going back to the loaded value restores the loaded entries as they
// were, so a contract saved before agent access existed (no entry at all) does
// not gain a `denied` entry the backend would count as an access change.
export const changeAgentAccess = (
  loaded: DataContract['customProperties'],
  current: DataContract['customProperties'],
  value: AgentAccess
): NonNullable<DataContract['customProperties']> =>
  value === getAgentAccess(loaded)
    ? [...(loaded ?? [])]
    : setAgentAccess(current, value);

export const getDataContractSaveError = (
  error: unknown,
  fallback: string
): string => {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return fallback;
  }
  if (error.status !== 403 || !('data' in error)) return fallback;

  const data = error.data;
  if (typeof data !== 'object' || data === null || !('detail' in data)) {
    return fallback;
  }
  return typeof data.detail === 'string' && data.detail.trim()
    ? data.detail
    : fallback;
};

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

export const dataContractSchemaError = (error: unknown): string | null => {
  const schema = (error as { data?: { schema?: unknown } })?.data?.schema;
  if (typeof schema === 'string') return schema;
  if (Array.isArray(schema)) {
    const messages = schema.filter(
      (item): item is string => typeof item === 'string'
    );
    return messages.length ? messages.join(' ') : null;
  }
  return null;
};

export const transformToYamlFormat = (schema: {
  name: string;
  physicalType: string;
  properties: Property[];
  example: any[];
  quality: QualityCheck[];
}): YamlSchema => {
  const transformQualityCheck = (check: QualityCheck): YamlQualityCheck => {
    const { constraints, ...preserved } = check;
    const transformed: YamlQualityCheck = {
      ...preserved,
      type: check.type.toLowerCase(),
    };
    delete transformed.level;
    delete transformed.property;

    if (constraints) {
      constraints.forEach((constraint) => {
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

const transformQualityCheckFromYaml = (
  check: YamlQualityCheck,
  level: 'Object' | 'Property',
  property?: string
): QualityCheck => {
  const constraints = Object.keys(check)
    .filter((key) => key.startsWith('must'))
    .map((operator) => ({
      operator,
      value: check[operator] as ConstraintValueType,
    }));
  const preserved = Object.fromEntries(
    Object.entries(check).filter(([key]) => !key.startsWith('must'))
  ) as Omit<QualityCheck, 'level' | 'property' | 'constraints'>;

  return {
    ...preserved,
    level,
    ...(level === 'Property' && { property }),
    type: String(check.type ?? 'sql').toUpperCase(),
    constraints,
  };
};

export const transformFromYamlFormat = (schema: YamlSchema) => ({
  name: schema.name || '',
  physicalType: schema.physicalType || '',
  properties:
    schema.properties?.map((property) => {
      const constraints = Object.keys(property)
        .filter(
          (key) => key !== 'name' && key !== 'logicalType' && key !== 'quality'
        )
        .map((key) =>
          key
            .replace(/([A-Z])/g, ' $1')
            .toUpperCase()
            .trim()
        );
      return {
        name: property.name,
        logicalType: property.logicalType,
        constraints,
        quality: property.quality?.map((check) =>
          transformQualityCheckFromYaml(check, 'Property', property.name)
        ),
      } as Property;
    }) ?? [],
  example: schema.example || [{}],
  quality:
    schema.quality?.map((check) =>
      transformQualityCheckFromYaml(check, 'Object')
    ) ?? [],
});

// ---------------------------------------------------------------------------
// Property name uniqueness (manual add/edit in the Schema step).
// ---------------------------------------------------------------------------

/** True when `name` collides with an existing property other than the one
 * being edited. Exact match: a schema can legitimately have both "id" and
 * "ID" as distinct properties (the real validation engine matches fields by
 * exact name), so names differing only in case are not a collision. */
export const isDuplicatePropertyName = (
  name: string,
  existingProperties: Property[],
  editingIndex: number | null
): boolean =>
  existingProperties.some((p, i) => i !== editingIndex && p.name === name);

// ---------------------------------------------------------------------------
// Sample-data prefill from a data-file import (opt-in at review time).
// ---------------------------------------------------------------------------

/** The Sample Data step's ten-row limit -- the same cap DummyDataTableForm
 *  enforces on the table and the backend applies to `sample_rows`. */
export const IMPORT_SAMPLE_ROW_LIMIT = 10;

/** Map a proposal's sample rows onto the Sample Data step's editable rows.
 *
 * Values are stringified for the table's text inputs: null and undefined
 * become empty strings, objects/arrays are JSON-encoded, everything else
 * goes through String(). Every property gets a key in every row (missing
 * values read as empty) so a blank in a REQUIRED column stays visible and
 * is caught by validateDummyData instead of the row being dropped silently.
 * Rows beyond the ten-row limit are not imported.
 */
export const buildImportedSampleRows = (
  sampleRows: Record<string, any>[] | undefined,
  propertyNames: string[]
): Record<string, any>[] => {
  if (!sampleRows || sampleRows.length === 0 || propertyNames.length === 0) {
    return [];
  }

  const stringifyCell = (value: any): string => {
    if (value === null || value === undefined) return '';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  };

  const rows: Record<string, any>[] = [];
  sampleRows.forEach((sample) => {
    if (rows.length >= IMPORT_SAMPLE_ROW_LIMIT) return;
    const row: Record<string, any> = {};
    propertyNames.forEach((name) => {
      row[name] = stringifyCell(
        sample && typeof sample === 'object' ? sample[name] : undefined
      );
    });
    rows.push(row);
  });
  return rows;
};

// ---------------------------------------------------------------------------
// Import warnings: shared between Schema Import and Sample Data import,
// since both call the same backend endpoint and get the same warning codes.
// ---------------------------------------------------------------------------

/** Warning codes that describe how a column would be typed or modeled as a
 * *schema property* (inferred logical type, nested structure). Sample Data
 * import never creates or types a property -- it only reads raw values into
 * a schema that already exists -- so these are noise there.
 * property_renamed/duplicate_property_name are deliberately NOT in this set:
 * they describe a transformation to the column's identity (which schema
 * property receives the file's values), which matters for Sample Data's
 * correctness just as much as Schema Import's. */
const SCHEMA_STRUCTURE_WARNING_CODES = new Set([
  'type_coerced',
  'unsupported_logical_type',
  'nested_property_dropped',
]);

export const isSchemaStructureWarning = (code: string): boolean =>
  SCHEMA_STRUCTURE_WARNING_CODES.has(code);

/** Map a backend warning code onto the `importWarnings` i18n key; fall back
 *  to the adapter's human `detail` (which also carries the raw value) when
 *  there is no key -- only codes the backend actually emits are listed
 *  (utils/schema_import.py). */
function warningTranslationKey(code: string): string | null {
  switch (code) {
    case 'property_renamed':
    case 'duplicate_property_name':
      return 'dataContract.addDataContract.importWarnings.columnRenamed';
    case 'multi_sheet_dropped':
      return 'dataContract.addDataContract.importWarnings.multiSheetDropped';
    case 'type_coerced':
      return 'dataContract.addDataContract.importWarnings.typeCoerced';
    case 'blank_header_dropped':
      return 'dataContract.addDataContract.importWarnings.blankHeaderDropped';
    case 'unsupported_logical_type':
      return 'dataContract.addDataContract.importWarnings.unsupportedLogicalType';
    case 'no_schema_found':
      return 'dataContract.addDataContract.importWarnings.noSchemaFound';
    case 'multi_schema_dropped':
      return 'dataContract.addDataContract.importWarnings.multiSchemaDropped';
    case 'sample_truncated':
      return 'dataContract.addDataContract.importWarnings.sampleTruncated';
    case 'headers_only':
      return 'dataContract.addDataContract.importWarnings.headersOnly';
    case 'nested_property_dropped':
      return 'dataContract.addDataContract.importWarnings.nestedPropertyDropped';
    default:
      return null;
  }
}

/** Render one backend warning as display text, translated when a key exists.
 *
 * The backend packs raw values into `detail`; split them back out so each
 * template receives the exact variable it declares:
 * - property_renamed / duplicate_property_name: detail "<orig> -> <new>",
 *   property = original name
 * - type_coerced: detail "<name>: <from> -> <to>", property = name
 * - blank_header_dropped: detail "Column <n> has no header and was dropped"
 * - unsupported_logical_type: detail "<name>: <type> cannot be represented...",
 *   property = name
 * - multi_schema_dropped: detail "Only the first model (<name>) was imported; <n> additional model(s)..."
 * - sample_truncated: detail "The file has <n> rows; ... first <limit> rows"
 * - nested_property_dropped: detail "<name>: nested fields/items were dropped",
 *   property = name
 */
export const translateImportWarning = (
  w: ImportWarningItem,
  t: TFunction
): string => {
  const key = warningTranslationKey(w.code);
  if (!key) return w.detail || w.code;

  const arrowTarget = w.detail.split('->').pop()?.trim() ?? '';
  switch (key) {
    case 'dataContract.addDataContract.importWarnings.columnRenamed':
      return t(key, {
        originalName: w.property || w.detail.split('->')[0].trim(),
        newName: arrowTarget || w.detail,
      });
    case 'dataContract.addDataContract.importWarnings.multiSheetDropped':
      return t(key);
    case 'dataContract.addDataContract.importWarnings.typeCoerced':
      return t(key, { name: w.property || '', type: arrowTarget });
    case 'dataContract.addDataContract.importWarnings.blankHeaderDropped': {
      const column = /Column (\d+)/.exec(w.detail)?.[1] ?? '';
      return t(key, { column });
    }
    case 'dataContract.addDataContract.importWarnings.unsupportedLogicalType': {
      const type = /: (\S+) cannot be represented/.exec(w.detail)?.[1] ?? '';
      return t(key, { name: w.property || '', type });
    }
    case 'dataContract.addDataContract.importWarnings.noSchemaFound':
      return t(key);
    case 'dataContract.addDataContract.importWarnings.multiSchemaDropped': {
      const match =
        /Only the first model \((.+?)\) was imported; (\d+) additional/.exec(
          w.detail
        );
      return t(key, {
        model: match?.[1] ?? '',
        count: Number(match?.[2] ?? 0),
      });
    }
    case 'dataContract.addDataContract.importWarnings.sampleTruncated': {
      const match = /has (\d+) rows.*first (\d+) rows/.exec(w.detail);
      return t(key, { rows: match?.[1] ?? '', limit: match?.[2] ?? '' });
    }
    case 'dataContract.addDataContract.importWarnings.headersOnly':
      return t(key);
    case 'dataContract.addDataContract.importWarnings.nestedPropertyDropped':
      return t(key, { name: w.property || '' });
    default:
      return w.detail || w.code;
  }
};
