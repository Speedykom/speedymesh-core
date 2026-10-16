import { useTranslation } from 'react-i18next';
import { skipToken } from '@reduxjs/toolkit/query/react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useGetTaskLogQuery } from '../process';
import { failureKind, namedFailure } from '@/modules/pipeline/utils/testRun';

interface RunFailureNoticeProps {
  dag_id: string;
  dag_run_id: string;
  /** The failed task; its log is read for the template's named reason. */
  task_id: string;
  onShowLog: () => void;
}

/** Why a run failed, in plain words, when the pipeline's template said so. */
export default function RunFailureNotice({
  dag_id,
  dag_run_id,
  task_id,
  onShowLog,
}: RunFailureNoticeProps) {
  const { t } = useTranslation();
  const { data } = useGetTaskLogQuery(
    dag_id && dag_run_id && task_id
      ? { dag_id, dag_run_id, task_id }
      : skipToken
  );
  const failure = data?.log ? namedFailure(data.log) : null;
  if (!failure) return null;
  return (
    <InlineAlert
      variant="error"
      message={
        <span className="flex flex-wrap items-start justify-between gap-3">
          <span className="flex flex-col gap-0.5 min-w-0">
            <span className="font-semibold">
              {t('dataProductExecution.lastRunFailed', {
                problem: t(
                  `pipeline.testRun.failure.${failureKind(failure.reason)}`
                ),
              })}
            </span>
            <span>{failure.message}</span>
            <span className="font-mono text-[11.5px] opacity-80">
              {failure.reason}
            </span>
          </span>
          <Button variant="neutral" size="sm" onClick={onShowLog}>
            {t('dataProductExecution.showLog')}
          </Button>
        </span>
      }
    />
  );
}
