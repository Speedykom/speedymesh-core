export interface PipelineData {
  name: string;
  description: string;
  check_status: string;
  check_text: string;
  parquet_path: string;
  path: string;
  user_id: string;
  created: string;
  instance?: string;
}

export interface PaginationParams {
  page: number;
  pageSize: number | '-1'; // -1 means get all items
  search?: string;
  filter_field?: string;
  filter_value?: string;
}

export interface PaginatedResponse<T> {
  status: string;
  data: T[];
  pagination: {
    page: number;
    page_size: number;
    total_items: number;
    total_pages: number;
  };
}

export interface PipelineDeleteRequest {
  name: string;
  dags: string[];
}

export interface Template {
  name: string;
  path: string;
}

export type TemplateList = {
  status: string;
  data: Array<Template>;
};

export interface Template {
  name: string;
  /** Uploaded by the user, rather than shipped with SpeedyMesh. */
  own?: boolean;
}

export interface Period {
  value: string;
  label: string;
}
export type Unit = {
  displayName: string;
  id: string;
};

interface HopContainer {
  name: string;
  status: string;
  port: string;
}

export interface HopResponse {
  status: 'success' | 'error';
  user: string;
  container: HopContainer;
  hop_web_ui_url: string;
}

/** A test run of the pipeline the wizard is about to create (backend sample_run.py). */
export interface TestRunColumn {
  name: string;
  /** The Parquet type, such as string, int64, double or timestamp[ms, tz=UTC]. */
  type: string;
  empty: number;
}

export interface TestRunState {
  status: 'waiting' | 'running' | 'passed' | 'failed' | 'timed_out';
  rowCount?: number;
  columns?: TestRunColumn[];
  rows?: Record<string, string | number | boolean | null>[];
  /** A template's named reason, such as FHIR_PAGE_LIMIT, when it failed. */
  reason?: string | null;
  message?: string;
}
