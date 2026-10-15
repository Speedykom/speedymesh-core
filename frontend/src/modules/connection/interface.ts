export type ConnectionFieldKind =
  | 'text'
  | 'url'
  | 'number'
  | 'password'
  | 'select';

export interface ConnectionField {
  key: string;
  label: string;
  kind: ConnectionFieldKind;
  required: boolean;
  secret: boolean;
  default: string | number | null;
  placeholder: string;
  help: string;
  options: { value: string; label: string }[];
  /** Shown only when another field has one of these values. */
  showIf: Record<string, string[]> | null;
}

export interface ConnectorType {
  type: string;
  label: string;
  category: 'health' | 'database' | 'api' | 'files' | string;
  description: string;
  fields: ConnectionField[];
}

export type ConnectionScope = 'user' | 'team';

export interface Connection {
  id: string;
  name: string;
  description: string;
  type: string;
  typeLabel: string;
  category: string;
  summary: string;
  config: Record<string, string | number>;
  /** Secret fields that have a saved value. The values themselves never leave the server. */
  secretsSet: string[];
  scope: ConnectionScope;
  teamId: string | null;
  teamName: string | null;
  ownerId: string;
  createdBy: string;
  updatedBy: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastTest: { ok: boolean | null; message: string; at: string | null };
  usedBy: number;
}

export interface ConnectionTeam {
  id: string;
  name: string;
}

export interface ConnectionListResponse {
  connections: Connection[];
  teams: ConnectionTeam[];
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  details?: Record<string, unknown>;
}

export type ConnectionValues = Record<string, string>;

/** How a chosen column's value is written; text when not set. */
export type ColumnType =
  | 'text'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'date'
  | 'datetime';

/** What a REST API connection answered, as the wizard's preview shows it. */
export interface ApiSampleDetails {
  rowLists: { path: string; count: number }[];
  rowsPath: string;
  rowCount: number;
  nextLinks: string[];
  columns: {
    name: string;
    path: string;
    type: ColumnType;
    example: string | null;
  }[];
  sample: Record<string, string | null>[];
}

/** The start of a CSV file at a web address, as the wizard's preview shows it. */
export interface FileSampleDetails {
  delimiter: 'comma' | 'semicolon' | 'tab' | 'pipe';
  header: string[];
  rowCount: number;
  columns: {
    name: string;
    path: string;
    type: ColumnType;
    example: string | null;
  }[];
  sample: Record<string, string | null>[];
}

export interface FileSampleResult {
  ok: boolean;
  message: string;
  details?: FileSampleDetails;
}

export interface ConnectionSampleResult {
  ok: boolean;
  message: string;
  details?: ApiSampleDetails;
}

export interface ConnectionPayload {
  name: string;
  description?: string;
  type?: string;
  scope: ConnectionScope;
  teamId?: string | null;
  values: ConnectionValues;
}
