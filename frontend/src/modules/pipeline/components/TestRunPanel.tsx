import { useEffect, useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useTranslation } from 'react-i18next';
import { FlaskConical } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useGetTestRunQuery, useStartTestRunMutation } from '../pipeline';
import { failureKind, typeLabel } from '../utils/testRun';

interface TestRunPanelProps {
  /** The fields Create would send, or null while the form can't be tested. */
  request: Record<string, unknown> | null;
}

const POLL_MS = 1000;

/** Run the pipeline the wizard is about to create on a few rows, and show them. */
export default function TestRunPanel({ request }: TestRunPanelProps) {
  const { t } = useTranslation();
  const [startTestRun, { isLoading: starting }] = useStartTestRunMutation();
  const [run, setRun] = useState<{ id: string; request: string } | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  // Poll every second until the run has an outcome.
  const [polling, setPolling] = useState(false);
  // currentData, not data: data keeps the previous run's result while the
  // next one loads, which would end the polling straight away.
  const { currentData: state, isError: lost } = useGetTestRunQuery(
    run ? run.id : skipToken,
    { pollingInterval: polling ? POLL_MS : 0 }
  );
  const finished =
    !!state && state.status !== 'waiting' && state.status !== 'running';
  // A run the backend can't find never finishes: stop asking.
  useEffect(() => {
    if (finished || lost) setPolling(false);
  }, [finished, lost]);

  const busy = starting || (!!run && !finished && !lost);
  const outdated =
    !!run && !!request && JSON.stringify(request) !== run.request;

  const start = async () => {
    if (!request) return;
    setStartError(null);
    try {
      const started = await startTestRun(request).unwrap();
      setRun({ id: started.id, request: JSON.stringify(request) });
      setPolling(true);
    } catch (e: any) {
      setRun(null);
      setPolling(false);
      setStartError(e?.data?.message || t('pipeline.testRun.couldNotStart'));
    }
  };

  const status = run ? state?.status : undefined;

  return (
    <div className="flex flex-col gap-3" data-testid="test-run-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-[13px] font-medium text-ink">
            {t('pipeline.testRun.title')}
          </span>
          <span className="text-[12.5px] text-tremor-content">
            {request
              ? t('pipeline.testRun.hint')
              : t('pipeline.testRun.needsSettings')}
          </span>
        </div>
        <Button
          variant="neutral"
          size="sm"
          icon={FlaskConical}
          loading={busy}
          disabled={!request || busy}
          onClick={start}
          data-testid="test-run-button"
        >
          {run ? t('pipeline.testRun.again') : t('pipeline.testRun.run')}
        </Button>
      </div>

      {startError && <InlineAlert variant="error" message={startError} />}

      {lost && run && (
        <InlineAlert variant="error" message={t('pipeline.testRun.lost')} />
      )}

      {busy && run && (
        <p className="text-[12.5px] text-tremor-content" role="status">
          {status === 'running'
            ? t('pipeline.testRun.running')
            : t('pipeline.testRun.waiting')}
        </p>
      )}

      {outdated && !busy && (
        <InlineAlert
          variant="warning"
          message={t('pipeline.testRun.outdated')}
        />
      )}

      {status === 'failed' && state && (
        <InlineAlert
          variant="error"
          message={
            <span className="flex flex-col gap-0.5">
              <span className="font-semibold">
                {t(`pipeline.testRun.failure.${failureKind(state.reason)}`)}
              </span>
              <span>{state.message}</span>
              {state.reason && (
                <span className="font-mono text-[11.5px] opacity-80">
                  {state.reason}
                </span>
              )}
            </span>
          }
        />
      )}

      {status === 'timed_out' && state && (
        <InlineAlert variant="warning" message={state.message} />
      )}

      {status === 'passed' && state?.columns && (
        <div className="flex flex-col gap-2">
          <InlineAlert
            variant="success"
            message={
              (state.rowCount ?? 0) >= 20
                ? t('pipeline.testRun.passedFirst', {
                    number: state.rows?.length ?? 0,
                  })
                : t('pipeline.testRun.passedAll', {
                    number: state.rowCount ?? 0,
                  })
            }
          />
          <div
            className="overflow-auto rounded-lg border border-tremor-border"
            style={{ maxHeight: '260px' }}
          >
            <table className="w-full text-[12.5px]">
              <thead className="sticky top-0">
                <tr className="bg-surface-muted border-b border-tremor-border">
                  {state.columns.map((column) => (
                    <th
                      key={column.name}
                      className="text-left px-3 py-2 font-medium text-ink whitespace-nowrap align-top"
                    >
                      <span className="block">{column.name}</span>
                      <span className="block font-mono text-[11px] font-normal text-tremor-content">
                        {t(`connections.columnType.${typeLabel(column.type)}`)}
                        {column.empty > 0 &&
                          ` · ${t('pipeline.testRun.empty', {
                            number: column.empty,
                          })}`}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(state.rows ?? []).map((row, index) => (
                  <tr
                    key={index}
                    className="border-b border-tremor-border last:border-0"
                  >
                    {state.columns!.map((column) => (
                      <td
                        key={column.name}
                        className="px-3 py-1.5 text-tremor-content whitespace-nowrap max-w-[240px] truncate"
                        title={String(row[column.name] ?? '')}
                      >
                        {row[column.name] === null
                          ? ''
                          : String(row[column.name])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
