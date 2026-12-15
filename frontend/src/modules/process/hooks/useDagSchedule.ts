import { useTranslation } from 'react-i18next';
import { formatSchedule, NO_SCHEDULE_LABEL } from '@/common/utils/schedule';
import { useGetDagByIdQuery } from '../process';

/**
 * - `loading`: the schedule is still being fetched.
 * - `ready`: the caller may read it, and it is shown.
 * - `restricted`: the backend refused the read (403). The DAG owner and
 *   anyone holding view, consume or own on the product may read it
 *   (SPEED-1966).
 * - `unavailable`: anything else, e.g. the product has no process chain yet.
 */
export type DagScheduleState =
  | 'loading'
  | 'ready'
  | 'restricted'
  | 'unavailable';

export interface DagSchedule {
  state: DagScheduleState;
  /** The schedule label, or the dash placeholder when it is not `ready`. */
  scheduleLabel: string;
  /**
   * The next run time, `null` for a chain with no next run (it runs once),
   * or `undefined` when the schedule is not `ready`. Callers format it.
   */
  nextRun: string | null | undefined;
}

/**
 * The schedule and next run of a data product's process chain.
 *
 * A refused or failed read used to fall through to the "no next run" branch,
 * so every reader who was not the DAG owner saw a daily product as "Executed
 * once". The state tells callers when there is no value to show at all.
 */
export function useDagSchedule(dagId: string | undefined): DagSchedule {
  const { t } = useTranslation();
  const { data, error, isLoading, isError } = useGetDagByIdQuery(dagId ?? '', {
    skip: !dagId,
  });

  if (isError) {
    const status = (error as { status?: number } | undefined)?.status;
    return {
      state: status === 403 ? 'restricted' : 'unavailable',
      scheduleLabel: NO_SCHEDULE_LABEL,
      nextRun: undefined,
    };
  }

  if (isLoading || !data) {
    return {
      state: dagId ? 'loading' : 'unavailable',
      scheduleLabel: NO_SCHEDULE_LABEL,
      nextRun: undefined,
    };
  }

  return {
    state: 'ready',
    scheduleLabel: formatSchedule(data.schedule, t),
    nextRun: data.next_dagrun ?? null,
  };
}
