export interface Tag {
  id: string;
  name: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
}

export interface Team {
  id: string;
  name: string;
  members: TeamMember[];
}

export interface Description {
  purpose: string;
  limitations: string;
  usage: string;
}

export interface Domain {
  id: string;
  name: string;
  description?: string;
}

export type ConformityStandard = 'dhis2' | 'fhir';

/** One fact behind a conformity badge (data_product/conformity.py). */
export interface ConformityItem {
  key: 'server' | 'source' | 'contract' | 'run';
  ok: boolean;
  reason?: string;
  connection?: string;
  server?: Record<string, string>;
  pipeline?: string;
  missing?: string[];
  failed?: string[];
}

/** A product's conformity badge as of its latest contract validation. The
 * catalog sends the standard and the level only. */
export interface Conformity {
  standard: ConformityStandard;
  level: 'conformant' | 'source';
  checkedAt?: string;
  items?: ConformityItem[];
}

/** A product's latest validation run as the catalogue lists it: its status
 * and compliance, never its checks. */
export interface LatestValidation {
  result: string;
  compliance_score: number | null;
  passed_checks: number;
  ran_checks: number;
  not_run_checks: number;
  timestamp_end: string;
}

/** The exact data contract version a data product was created against. */
export interface PinnedDataContractVersion {
  id: string;
  version: string;
}

export interface DataProduct {
  id: string;
  apiVersion: string;
  kind: string;
  name: string;
  version: string;
  description: Description;
  creation_date: string;
  created_at?: string | null;
  last_update: string;
  output_ports: any;
  data_contract?: string | null;
  data_contract_version?: PinnedDataContractVersion | null;
  input_ports: any;
  consumers: string;
  data_pipeline: string;
  organization: string;
  team: Team;
  domain?: string;
  domain_name?: string | null;
  scheduleDate: Date | undefined;
  scheduleInterval: string;
  nextExecution: Date;
  accessRole: string;
  tags: string[];
  access_type: string;
  enable_preview?: boolean;
  match_reason?: 'domain' | 'tag' | 'popular' | null;
  conformity?: Conformity | null;
  /** Catalogue only: null when the product was never validated. */
  latest_validation?: LatestValidation | null;
}

// Envelope returned by GET /dataproduct/catalog/ (DataProductCatalogView).
export interface DataProductCatalogResponse {
  resources: DataProduct[];
  page: number;
  total_pages: number;
  total_count: number;
  has_next: boolean;
  has_previous: boolean;
}

export interface DataProductPermission {
  id: string;
  scopes: DataProductScope[];
}

export enum DataProductScope {
  view = 'view',
  edit = 'edit',
  own = 'own',
  consume = 'consume',
}

export interface TagCreateRequest {
  name: string;
}

export interface DataProductResponse {
  data_products: DataProduct[];
}

export interface DataProductVersion {
  object_name: string;
  version_id: string;
  is_latest: boolean;
  last_modified: string;
  size: number;
  etag: string;
}

export interface DataProductVersionsResponse {
  status: string;
  versions: DataProductVersion[];
  message?: string;
}

export interface DataProductYamlVersionResponse {
  status: string;
  yaml_content: string;
  parsed_yaml?: unknown;
  message?: string;
  details?: string;
}

export interface DataProductCreateUpdateRequest {
  id?: string;
  data_contract_id?: string;
  name: string;
  description: Description;
  scheduleDate: Date | undefined;
  scheduleInterval: string;
  output_ports?: any;
  input_ports: any;
  consumers: string;
  data_pipeline: string;
  organization: string;
  team: Team;
  domain: string;
  domain_name?: string | null;
  access_type?: string;
  tags: string[];
  enable_preview?: boolean;
}

export interface DataPreviewColumn {
  name: string;
  dtype: string;
}

export interface DataProductPreviewResponse {
  columns: DataPreviewColumn[];
  rows: Record<string, any>[];
  row_count: number;
  page?: number;
  page_size?: number;
  total_pages?: number;
  filtered_row_count?: number;
  total_rows?: number;
  total_columns?: number;
  source: string;
  masked: boolean;
}

export interface DataProductAccessRequest {
  access_requests: {
    user: {
      username: string;
      first_name: string;
      last_name: string;
      team: string;
    };
    data_product: string;
    type: string;
  }[];
}

export interface ValidationResult {
  id: string;
  data_product_id: string;
  data_contract_id: string;
  data_contract_version: string;
  timestamp_start: string;
  timestamp_end: string;
  result: string;
  detailLevel: 'summary' | 'full';
  summary: ValidationDimensionSummary;
  /** Percentage of the checks that ran which passed; null when none ran. */
  compliance_score?: number | null;
  /** Checks that ran (passed, failed or warning) and how many of them passed. */
  passed_checks?: number;
  ran_checks?: number;
  /** Checks that could not run (error, skipped or unknown); not in the score. */
  not_run_checks?: number;
  checks?: ValidationCheck[];
  details?: any;
}

/** Whether the caller may run the validation again, and whether a run is in
 * progress (SPEED-1865). */
export interface ValidationRunState {
  can_run: boolean;
  running: boolean;
  /** How long the run in progress has been going, counted on the server; null when none is. */
  running_seconds?: number | null;
  /** When that run began, on the server's clock; null when none is going. */
  running_since?: string | null;
  /** The step the run is on: `preparing`, `checking` or `saving`. */
  step?: string | null;
  /** How long this product's last runs took; null before any run. */
  usual_seconds?: number | null;
  /** Another product on the same data contract is being validated, so this one has to wait. */
  contract_busy?: boolean;
}

/** One validation run on the health chart: its date, status and compliance. */
export interface ValidationTrendPoint {
  timestamp_end: string;
  result: string;
  compliance_score: number | null;
  passed_checks: number;
  ran_checks: number;
  not_run_checks: number;
}

/** The periods the health chart offers, in days. */
export type ValidationTrendDays = 7 | 30 | 90;

export interface ValidationTrend {
  days: ValidationTrendDays;
  /** Oldest first. */
  points: ValidationTrendPoint[];
}

export interface ValidationCheck {
  type: string;
  name: string;
  result: string;
  reason: string | null;
  ruleId: string | null;
  dimension: ValidationDimension | null;
  template: string | null;
  scope: 'contract' | 'model' | 'field';
  field: string | null;
  observedValue?: unknown;
  details: {
    model: string | null;
    field: string | null;
    diagnostics: unknown;
  };
}

export type ValidationDimension =
  | 'schema'
  | 'completeness'
  | 'uniqueness'
  | 'validity'
  | 'freshness'
  | 'volume';

export type ValidationStatus =
  | 'not_run'
  | 'passed'
  | 'failed'
  | 'warning'
  | 'error'
  | 'skipped'
  | 'unknown';

export interface ValidationDimensionSummaryEntry {
  status: ValidationStatus;
  counts: {
    total: number;
    passed: number;
    failed: number;
    warning: number;
    error: number;
    skipped: number;
    unknown: number;
  };
}

export type ValidationDimensionSummary = Record<
  ValidationDimension,
  ValidationDimensionSummaryEntry
>;

export interface DataProductToken {
  id: string;
  owner_id: string;
  data_product_id: string;
  token_name: string;
  token_value: string;
  download_url: string;
  created_at: string;
  expires_at: string;
}

export interface GenerateDownloadLinkResponse {
  download_link: string;
  download_url: string;
  expires_at: string;
  token_name: string;
}

export interface CreateTokenRequest {
  ownerId: string;
  token_name: string;
}

export interface CreateExposureRequest {
  exposure_name: string;
  duration: string;
  owner_id: string;
  data_product_id: string;
}

export interface DataProductExposure {
  id: string;
  owner_id: string;
  data_product_id: string;
  data_product_name: string;
  token_value: string;
  exposure_name: string;
  duration: string;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  file_size: number;
  file_name: string;
  is_expired: boolean;
  is_accessible: boolean;
  public_url?: string;
}

export interface ExposureDetails {
  file_name: string;
  file_size: number;
  format: string;
  created_at: string;
  expires_at: string;
  duration: string;
  is_expired: boolean;
  download_urls: {
    parquet: string;
    csv: string;
    excel: string;
  };
}

export interface DataProductExposureEnhanced {
  id: string;
  owner_id: string;
  data_product_id: string;
  data_product_name: string;
  token_value: string;
  exposure_name: string;
  duration: string;
  created_at: string;
  expires_at: string;
  is_active: boolean;
  file_size: number;
  file_name: string;
  is_expired: boolean;
  is_accessible: boolean;
}

export type LineageFlowStage =
  | 'airflow'
  | 'hop'
  | 'minio'
  | 'clickhouse'
  | 'backend_db'
  | 'superset';

export type LineageInputStage = `hop_input_${number}`;

export type LineageStage = LineageFlowStage | LineageInputStage;

export const isHopInputStage = (stage: string): stage is LineageInputStage =>
  stage.startsWith('hop_input_');

export type LineageNodeError =
  | 'datahub_unavailable'
  | 'datahub_auth_error'
  | 'fetch_failed'
  | null;

export interface LineageSchemaField {
  name: string | null;
  type: string | null;
  native_type: string | null;
  nullable?: boolean;
  description?: string | null;
}

export interface LineageJob {
  urn: string;
  job_id: string | null;
  name: string | null;
  type?: unknown;
  external_url?: string | null;
  input_datasets: string[];
  output_datasets: string[];
}

export interface LineageNodeTechnical {
  entity_type: string;
  // dataset
  platform?: string;
  name?: string | null;
  description?: string | null;
  custom_properties?: Record<string, string>;
  sub_types?: string[];
  removed?: boolean;
  schema?: LineageSchemaField[];
  // dataFlow
  external_url?: string | null;
  jobs?: LineageJob[];
  // dataJob (superset anchor)
  anchor_urn?: string;
  input_datasets?: string[];
  output_datasets?: string[];
}

export interface LineageHopInput {
  transform: string | null;
  transform_type: string | null;
  kind: 'file' | 'http' | 'service' | 'database' | 'unknown';
  reference: string | null;
}

export interface LineageHopTransform {
  name: string;
  type: string;
  role: 'input' | 'output' | 'processing';
}

export interface LineageHopDetail {
  pipeline_name: string | null;
  transform_count: number;
  transforms: LineageHopTransform[];
  inputs: LineageHopInput[];
  outputs: string[];
  hop_count: number;
}

export interface LineageRelationshipRef {
  type: string;
  urn: string | null;
  entity_type: string | null;
}

export interface LineageNode {
  stage: LineageStage;
  layer: string;
  platform: string;
  entity_type: string | null;
  title: string;
  urn: string | null;
  exists_in_datahub: boolean;
  technical: LineageNodeTechnical | null;
  context: Record<string, unknown>;
  datahub_relationships: {
    upstream: LineageRelationshipRef[];
    downstream: LineageRelationshipRef[];
  };
  error: LineageNodeError;
  hop?: LineageHopDetail;
}

export interface LineageEdge {
  upstream: LineageStage;
  downstream: LineageStage;
  upstream_urn: string | null;
  downstream_urn: string | null;
  relationship: string;
  description: string;
  origin: string;
  datahub_confirmed: boolean;
}

export interface LineageSummary {
  total_stages: number;
  stages_resolved_in_datahub: number;
  complete: boolean;
  stages_absent_from_datahub?: number;
  datahub_available: boolean;
  datahub_auth_ok: boolean;
}

export interface LineageDataProductContext {
  id: string;
  name: string;
  version: string;
  kind?: string;
  domain?: string | null;
  organization?: string;
  owner?: { id: string; name: string } | null;
  team?: Team | Record<string, unknown>;
  description?: Record<string, unknown>;
  access_type?: string;
  data_pipeline?: string;
  schedule_interval?: string | null;
  tags?: string[];
  creation_date?: string | null;
  last_update?: string | null;
  is_published_to_dataspace?: boolean;
}

export type LineageLane =
  | 'sources'
  | 'pipeline'
  | 'storage'
  | 'product'
  | 'consumers';

export type LineageGraphNodeType =
  | 'source'
  | 'dataFlow'
  | 'dataJob'
  | 'dataset'
  | 'dataProduct'
  | 'dataContract'
  | 'chart'
  | 'dashboard'
  | 'stage';

export interface LineageOwner {
  urn: string | null;
  name: string | null;
  kind: 'user' | 'group';
  type: string | null;
}

export interface LineageNamedRef {
  urn: string | null;
  name: string | null;
}

/** One card of the lineage graph, read from DataHub (or the fixed stages). */
export interface LineageGraphNode {
  id: string;
  urn: string | null;
  lane: LineageLane;
  type: LineageGraphNodeType | string;
  subtype: string | null;
  name: string;
  platform: string;
  description: string | null;
  owners: LineageOwner[];
  team: LineageNamedRef | null;
  domain: LineageNamedRef | null;
  tags: string[];
  status:
    | 'ok'
    | 'removed'
    | 'awaiting_first_run'
    | 'not_catalogued'
    | 'unknown'
    | string;
  last_changed: string | null;
  portal_url: string | null;
  ports?: { urn: string; name: string }[];
  /** The port a logical dataset (subtype logical) stands for. */
  port?: string;
  /** The flow card that visually contains this task. */
  flow_id?: string;
  /** The Airflow schedule carried by a flow; null means none is recorded (unknown), "None" means manual. */
  schedule?: string | null;
  hop?: LineageHopDetail;
  /** Local pipeline metadata used when the catalogue has not seen the first run. */
  source?: 'pipeline_file' | string;
  contract?: {
    id: string;
    version: string;
    status: string;
    last_validation: { result: string; time: string } | null;
  };
}

export interface LineageGraphEdge {
  from: string;
  to: string;
  relationship: string;
}

export interface LineageGraph {
  source: 'datahub' | 'fixed_stages';
  fallback_reason: string | null;
  lanes: LineageLane[];
  nodes: LineageGraphNode[];
  edges: LineageGraphEdge[];
  impact: { charts: number; dashboards: number; products: number };
}

export interface DataProductLineageResponse {
  data_product: LineageDataProductContext;
  lineage: {
    flow: LineageStage[];
    nodes: LineageNode[];
    edges: LineageEdge[];
    summary: LineageSummary;
  };
  /** Absent from a backend older than the graph. */
  graph?: LineageGraph;
}
