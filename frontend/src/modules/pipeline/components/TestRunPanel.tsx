import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlaskConical } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useStartTestRunMutation } from '../pipeline';
import { useTestRunResult } from '../hooks/useTestRunResult';
import TestRunOutcome from './TestRunOutcome';

interface TestRunPanelProps {
  /** The fields Create would send, or null while the form can't be tested. */
  request: Record<string, unknown> | null;
}

/** Run the pipeline the wizard is about to create on a few rows, and show them. */
export default function TestRunPanel({ request }: TestRunPanelProps) {
  const { t } = useTranslation();
  const [startTestRun, { isLoading: starting }] = useStartTestRunMutation();
  const [run, setRun] = useState<{ id: string; request: string } | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const { state, lost, finished } = useTestRunResult(run ? run.id : null);

  const busy = starting || (!!run && !finished && !lost);
  const outdated =
    !!run && !!request && JSON.stringify(request) !== run.request;

  const start = async () => {
    if (!request) return;
    setStartError(null);
    try {
      const started = await startTestRun(request).unwrap();
      setRun({ id: started.id, request: JSON.stringify(request) });
    } catch (e: any) {
      setRun(null);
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

      {finished && state && <TestRunOutcome state={state} />}
    </div>
  );
}
