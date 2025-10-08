export interface DagDetails {
  name: string;
  dag_id: string;
  dag_display_name: string;
  data_source_name: string;
  start_date: any;
  schedule_interval: string;
  status: boolean;
  description: string;
  last_parsed_time: string;
  next_dagrun: string;
  next_dagrun_create_after: string;
  dataset_id: number;
  dataset_url: string;
  latest_dag_run_status?: string | null;
}

export interface DagRun {
  dag_id: string;
  dag_run_id: string;
  state: string;
}

export interface DagRunTask {
  task_id: string;
  state: string;
  start_date: string;
}

export interface DagDetailsResponse {
  dags: DagDetails[];
}

export interface DagRunsResponse {
  dag_runs: DagRun[];
}

export interface DagRunTasksRequest {
  dag_id: string;
  dag_run_id: string;
}

export interface DagRunTasksResponse {
  tasks: DagRunTask[];
}

export interface BackupFile {
  filename: string;
  date: string; // YYYY-MM-DD
  path: string;
}

export interface FilesByService {
  [service: string]: BackupFile[];
}

export interface BackupFilesResponse {
  files_by_service: FilesByService;
}

export interface DagRunCreateRequest {
  dag_id: string;
  backup_date?: string;
}
