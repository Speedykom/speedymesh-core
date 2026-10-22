import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import TestRunOutcome from './TestRunOutcome';
import type { SavedPipelineTestRun } from '../hooks/useSavedPipelineTestRun';

/** Below the Hop editor: the rows a test of the saved pipeline produced. */
export default function PipelineTestResult({
  testRun,
}: {
  testRun: SavedPipelineTestRun;
}) {
  const { t } = useTranslation();
  if (!testRun.open) return null;
  const { state } = testRun;

  return (
    <section
      aria-label={t('pipeline.helper.result.title')}
      className="rounded-[14px] border border-gray-200 bg-white p-5 flex flex-col gap-3"
      data-testid="pipeline-test-result"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-gray-900">
            {t('pipeline.helper.result.title')}
          </h2>
          <p className="text-[13px] text-gray-500">
            {t('pipeline.helper.result.note')}
          </p>
        </div>
        <Button variant="neutral" size="sm" onClick={testRun.close}>
          {t('buttons.close')}
        </Button>
      </div>

      {testRun.lost && (
        <InlineAlert variant="error" message={t('pipeline.testRun.lost')} />
      )}
      {testRun.busy && (
        <p className="text-[13px] text-gray-600" role="status">
          {state?.status === 'running'
            ? t('pipeline.helper.result.running')
            : t('pipeline.testRun.waiting')}
        </p>
      )}
      {testRun.finished && state && (
        <TestRunOutcome state={state} maxHeight={360} />
      )}
    </section>
  );
}
