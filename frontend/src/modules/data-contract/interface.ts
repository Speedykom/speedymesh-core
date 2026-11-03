export interface DataContract {
  id: string;
  apiVersion: string;
  kind: string;
  name: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  schema: Schema;
  servers: Array<{ [key: string]: any }>;
  customProperties?: ContractCustomProperty[];
  contractCreatedTs: string;
  // Why the caller may read it; set by the list endpoint only
  access?: 'owner' | 'team' | 'granted';
}

export interface TeamMember {
  userID: string;
  username: string;
  role: string;
}

export interface Description {
  purpose: string;
  limitations: string;
  usage: string;
}

export interface Schema {
  name: string;
  physicalType: string;
  properties: Property[];
  example: Record<string, any>[];
  quality?: QualityCheck[];
}

export interface Property {
  name: string;
  logicalType: string;
  constraints?: string[];
  quality?: QualityCheck[];
}

export interface QualityCheck {
  name: string;
  description: string;
  level: string;
  property?: string; // Only required for property-level checks
  type: string;
  query: string;
  dimension?: OdcsQualityDimension;
  customProperties?: QualityCustomProperty[];
  constraints?: Constraint[];
}

export type QualityRuleTemplate =
  | 'not-null-ratio'
  | 'unique'
  | 'range'
  | 'allowed-values'
  | 'freshness'
  | 'row-count'
  | 'advanced-sql';

export interface QualityCheckDraft {
  name: string;
  description: string;
  level: string;
  property?: string;
  type: string;
  query: string;
  constraints: Constraint[];
  customProperties?: QualityCustomProperty[];
  dimension?: OdcsQualityDimension;
  preservedFields?: Record<string, unknown>;
  template: QualityRuleTemplate;
  ratioThreshold: string;
  minimum: string;
  maximum: string;
  allowedValues: string;
  freshnessHours: string;
}

export interface QualityCheckTarget {
  propertyIndex: number | null;
  qualityIndex: number;
}

export type PortalQualityDimension =
  | 'schema'
  | 'completeness'
  | 'uniqueness'
  | 'validity'
  | 'freshness'
  | 'volume';

export type OdcsQualityDimension =
  | 'schema'
  | 'completeness'
  | 'uniqueness'
  | 'conformity'
  | 'timeliness'
  | 'coverage';

// A contract level custom property. The value is free JSON, unlike the
// quality rule properties below.
export interface ContractCustomProperty {
  property: string;
  value: unknown;
}

export interface QualityCustomProperty {
  property: string;
  value: string | number | boolean | null;
}

export interface Constraint {
  operator: string;
  value: ConstraintValueType;
}

export type ConstraintValueType =
  | number
  | string
  | boolean
  | (number | string)[]
  | [number, number];

// YAML specific interfaces
export interface YamlProperty
  extends Omit<Property, 'constraints' | 'quality'> {
  [key: string]: any; // For property constraints as keys
  quality?: YamlQualityCheck[];
}

export type YamlQualityCheck = Omit<
  QualityCheck,
  'constraints' | 'level' | 'property'
> &
  Record<string, unknown>;

export interface YamlSchema {
  name: string;
  physicalType: string;
  properties: YamlProperty[];
  example: any[];
  quality: YamlQualityCheck[];
}

export interface TransformedDataContract {
  id: string;
  apiVersion: string;
  kind: string;
  name: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
  schema: YamlSchema;
  servers: Array<{ [key: string]: any }>;
  customProperties?: ContractCustomProperty[];
  contractCreatedTs: string;
}

export interface Version {
  object_name: string;
  version_id: string | null;
  is_latest: string | null;
  last_modified: string;
  size: number | null;
  etag: string | null;
}

// ---------------------------------------------------------------------------
// Schema import preview: POST /api/datacontract/import-file/
// ---------------------------------------------------------------------------

export interface ImportWarningItem {
  /** Stable machine key the review banner maps onto i18n copy. */
  code: string;
  /** Human-readable fallback (also carries the original value). */
  detail: string;
  property?: string | null;
}

/** Payload returned by the backend import-file endpoint (pure preview). */
export interface SchemaImportProposal {
  schema_name: string;
  physical_type: string;
  properties: Property[];
  sample_rows?: Record<string, any>[];
  warnings?: ImportWarningItem[];
  // File metadata surfaced to the wizard for the side-by-side review banner.
  file_name: string;
  file_type: string;
  file_size_bytes: number;
  columns: number;
  rows: number;
  max_supported_size_bytes: number;
  max_supported_size_label: string;
  max_supported_cells: number;
  max_supported_cells_label: string;
}

/** What the review/apply UI hands back to the shared SchemaForm callback.
 *
 * ``properties`` is the fully resolved column list (replace-all result or the
 * append result after collision resolution) -- the view must never receive a
 * list that contains silent duplicates. Schema import never touches example
 * data; importing example rows is a separate action (see
 * ImportSampleDataFromFile), applied as a plain row array.
 */
export interface ImportApplyPayload {
  properties: Property[];
  /** True when this apply replaced all existing columns (drop sample data). */
  replaceAll: boolean;
  /** Columns of the file left out because they already exist (add mode). */
  skippedCount?: number;
  schemaName?: string;
  physicalType?: string;
}
