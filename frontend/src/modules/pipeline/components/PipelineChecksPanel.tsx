import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Check,
  FlaskConical,
  Loader2,
  PanelRightClose,
  X,
} from 'lucide-react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useGetPipelineChecksQuery } from '../pipeline';
import type { PipelineCheck } from '../interface';
import type { SavedPipelineTestRun } from '../hooks/useSavedPipelineTestRun';

interface PipelineChecksPanelProps {
  name: string;
  testRun: SavedPipelineTestRun;
}

const LEVEL_STYLE: Record<PipelineCheck['level'], string> = {
  error: 'bg-red-50 text-red-700',
  warning: 'bg-amber-50 text-amber-700',
  ok: 'bg-green-50 text-green-700',
};

function LevelIcon({ level }: { level: PipelineCheck['level'] }) {
  const { t } = useTranslation();
  const Icon =
    level === 'error' ? X : level === 'warning' ? AlertTriangle : Check;
  return (
    <span
      className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center ${LEVEL_STYLE[level]}`}
      role="img"
      aria-label={t(`pipeline.helper.level.${level}`)}
    >
      <Icon className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
    </span>
  );
}

/**
 * The Hop editor's side panel: what the pipeline still needs, and a test on a
 * few rows. Folded to a thin strip beside the editor so Hop keeps its width;
 * opened, it slides over the editor. It opens by itself when an error appears.
 */
export default function PipelineChecksPanel({
  name,
  testRun,
}: PipelineChecksPanelProps) {
  const { t } = useTranslation();
  const { data, isLoading, isFetching, isError } =
    // A save inside Hop Web is invisible to this page, so check again when
    // the user comes back to it and every little while.
    useGetPipelineChecksQuery(name, {
      pollingInterval: 15_000,
      refetchOnFocus: true,
    });

  const describe = (check: PipelineCheck) => {
    const values = {
      steps: check.steps.join(', '),
      setting: check.detail
        ? t(`dataPipelines.checkText.${check.detail}`, check.detail)
        : '',
    };
    return {
      title: t(`pipeline.helper.check.${check.id}.title`, values),
      text: t(`pipeline.helper.check.${check.id}.text`, values),
    };
  };

  const checks = data?.checks ?? [];
  const allPassed = !!data && checks.every((check) => check.level === 'ok');
  const errors = checks.filter((check) => check.level === 'error').length;
  const warnings = checks.filter((check) => check.level === 'warning').length;

  const [open, setOpen] = useState(false);
  // Open by itself when the pipeline goes from no errors (or not checked yet)
  // to some, not on every poll that still finds the same ones.
  const errorsBefore = useRef<number | null>(null);
  useEffect(() => {
    if (!data) return;
    if (errors > 0 && !errorsBefore.current) setOpen(true);
    errorsBefore.current = errors;
  }, [data, errors]);

  const summary = !data
    ? t('pipeline.helper.title')
    : errors
      ? t('pipeline.helper.toFix', { number: errors })
      : warnings
        ? t('pipeline.helper.advice', { number: warnings })
        : t('pipeline.helper.builtRight');

  return (
    <div className="relative shrink-0 flex">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="pipeline-checks-panel"
        aria-label={`${t('pipeline.helper.title')}: ${summary}`}
        title={summary}
        className="w-14 flex flex-col items-center gap-3 py-4 rounded-[14px] border border-gray-200 bg-white hover:bg-gray-50 transition-colors"
        data-testid="pipeline-checks-strip"
      >
        {isLoading ? (
          <Loader2
            className="w-5 h-5 text-gray-400 animate-spin"
            aria-hidden="true"
          />
        ) : errors ? (
          <span className="min-w-7 h-7 px-1.5 rounded-full bg-red-600 text-white text-[13px] font-semibold flex items-center justify-center">
            {errors}
          </span>
        ) : warnings ? (
          <span className="min-w-7 h-7 px-1.5 rounded-full bg-amber-100 text-amber-800 text-[13px] font-semibold flex items-center justify-center">
            {warnings}
          </span>
        ) : (
          <span className="w-7 h-7 rounded-full bg-green-700 flex items-center justify-center">
            <Check
              className="w-4 h-4 text-white"
              strokeWidth={3}
              aria-hidden="true"
            />
          </span>
        )}
        {testRun.busy && (
          <FlaskConical
            className="w-4 h-4 text-primary animate-pulse"
            aria-hidden="true"
          />
        )}
        <span className="text-[13px] font-medium text-gray-700 [writing-mode:vertical-rl] rotate-180">
          {t('pipeline.helper.title')}
        </span>
      </button>

      {open && (
        <aside
          id="pipeline-checks-panel"
          aria-label={t('pipeline.helper.title')}
          className="absolute right-0 top-0 z-30 h-full w-[360px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-[14px] border border-gray-200 bg-white p-5 flex flex-col gap-3 shadow-xl"
          data-testid="pipeline-checks-panel"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-semibold text-gray-900">
              {t('pipeline.helper.title')}
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t('pipeline.helper.close')}
              title={t('pipeline.helper.close')}
              className="w-9 h-9 rounded-[8px] flex items-center justify-center text-gray-500 hover:bg-gray-100"
              data-testid="pipeline-checks-close"
            >
              <PanelRightClose className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {isLoading ? (
            <p className="text-[13px] text-gray-500" role="status">
              {t('pipeline.helper.loading')}
            </p>
          ) : isError || !data ? (
            <InlineAlert
              variant="error"
              message={t('pipeline.helper.loadFailed')}
            />
          ) : (
            <>
              {allPassed ? (
                <div className="flex items-center gap-3 rounded-[10px] bg-green-50 px-4 py-3">
                  <span className="w-7 h-7 rounded-full bg-green-700 flex items-center justify-center shrink-0">
                    <Check
                      className="w-4 h-4 text-white"
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  </span>
                  <div>
                    <p className="text-[14px] font-semibold text-green-900">
                      {t('pipeline.helper.builtRight')}
                    </p>
                    <p className="text-[13px] text-green-800">
                      {t('pipeline.helper.allPassed', {
                        number: checks.length,
                      })}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-[13px] leading-5 text-gray-600">
                  {t('pipeline.helper.intro')}
                </p>
              )}

              <ul
                className={`flex flex-col ${isFetching ? 'opacity-60' : ''}`}
                aria-busy={isFetching}
              >
                {checks.map((check, index) => {
                  const { title, text } = describe(check);
                  return (
                    <li
                      key={`${check.id}-${index}`}
                      className="flex gap-3 py-3 border-t border-gray-100 first:border-t-0"
                    >
                      <LevelIcon level={check.level} />
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-gray-900 break-words">
                          {title}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-5 text-gray-600 break-words">
                          {text}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          <div className="mt-auto pt-4 border-t border-gray-100 flex flex-col gap-2">
            {testRun.startError && (
              <InlineAlert variant="error" message={testRun.startError} />
            )}
            <Button
              variant={data?.ready ? 'primary' : 'neutral'}
              size="lg"
              icon={FlaskConical}
              loading={testRun.busy}
              disabled={!data?.ready || testRun.busy}
              onClick={testRun.start}
              className="w-full justify-center"
              data-testid="saved-test-run-button"
            >
              {testRun.busy
                ? t('pipeline.helper.trying')
                : testRun.started
                  ? t('pipeline.helper.tryAgain')
                  : t('pipeline.helper.try')}
            </Button>
            <p className="text-[12.5px] text-gray-500 text-center">
              {data && !data.ready
                ? t('pipeline.helper.blocked')
                : t('pipeline.helper.tryNote')}
            </p>
          </div>
        </aside>
      )}
    </div>
  );
}
