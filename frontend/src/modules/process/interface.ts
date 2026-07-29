import { Description } from '../data-product/interface';

export interface DagForm {
  name: string;
  id: string;
  pipeline: string;
  schedule_interval: string;
  description: Description;
  date?: string;
}

export interface ScheduleInterval {
  __type: string;
  value: string;
}

export interface DagDetails {
  name: string;
  dag_id: string;
  dag_display_name: string;
  data_source_name: string;
  start_date: any;
  schedule_interval: ScheduleInterval;
  status: boolean;
  is_paused?: boolean;
  description: Description;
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
  start_date?: string;
  end_date?: string;
  run_type?: string;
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
  total_entries: number;
}

export interface DagRunsRequest {
  dag_id: string;
  limit?: number;
  offset?: number;
  state?: string;
}

export interface DagPipelineResponse {
  pipeline: string;
}

export interface DagPipelineRequest {
  old_pipeline: string;
  new_pipeline: string;
  dag_id: string;
}

export interface DagRunTasksRequest {
  dag_id: string;
  dag_run_id: string;
}

export interface DagRunTasksResponse {
  tasks: DagRunTask[];
}

export interface DagDatasetResponse {
  dataset: {
    id: number;
    url: string;
  };
}
