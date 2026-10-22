// The steps of a run carry the names the platform gave them. The screens show
// a plain name instead, and keep the original one for anyone who needs to match
// it to the logs.
export type ExecutionStepKey = 'load' | 'run' | 'save' | 'show';

const KNOWN_STEPS: Record<string, ExecutionStepKey> = {
  pipeline_minio: 'load',
  clickhouse_ingestion: 'save',
  link_dataset_to_superset: 'show',
};

// The step that runs the pipeline is named after the pipeline's own file, so
// it is recognised by its extension and not by a fixed name.
export function executionStepKey(taskId: string): ExecutionStepKey | null {
  if (taskId in KNOWN_STEPS) return KNOWN_STEPS[taskId];
  return taskId.toLowerCase().endsWith('.hpl') ? 'run' : null;
}
