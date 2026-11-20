import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import {
  dataProductApi,
  useGetLatestValidationResultQuery,
  useGetValidationRunStateQuery,
  useStartValidationRunMutation,
} from '@/modules/data-product/data-product';

// While a run is under way the page asks every few seconds, and stops once
// the new result is in.
const POLL_MS = 3000;
// A run that has stopped without a new result after this long did not complete.
const GIVE_UP_MS = 10000;

const CANNOT_START = ['NO_CONTRACT', 'NO_DATA', 'VALIDATION_RUNNING'] as const;
type CannotStart = (typeof CANNOT_START)[number];
export type RunNotice =
  | 'started'
  | 'finished'
  | 'notCompleted'
  | 'failedToStart'
  | CannotStart;

/** Running a product's contract validation again (SPEED-1865): whether the
 * person may, whether a run is going, and what to tell them. A run started
 * elsewhere (new data, a contract change) is followed the same way, so the
 * button is never left waiting. */
export function useValidationRun(
  dataProductId: string,
  latestId: string | undefined
) {
  const dispatch = useDispatch();
  const [watch, setWatch] = useState<{ from: string | null; at: number }>();
  const [notice, setNotice] = useState<RunNotice | null>(null);
  // Bumped by the timer, so the checks below run again on every poll.
  const [tick, setTick] = useState(0);

  const { data: state, refetch: refetchState } = useGetValidationRunStateQuery({
    dataProductId,
  });
  const { refetch: refetchLatest } = useGetLatestValidationResultQuery({
    dataProductId,
  });
  const [startRun, { isLoading: starting }] = useStartValidationRunMutation();
  // The timer reads the latest refetch functions through a ref, so a new
  // function on a re-render never restarts it before its first tick.
  const refetch = useRef({ refetchState, refetchLatest });
  refetch.current = { refetchState, refetchLatest };
  const watching = Boolean(watch);

  useEffect(() => {
    if (state?.running && !watch) {
      setWatch({ from: latestId ?? null, at: Date.now() });
    }
  }, [state?.running, watch, latestId]);

  // A plain timer while a run is watched, rather than the query's polling: an
  // unchanged answer keeps the same object, so the checks below would not run
  // again, and a run that ended without a result would be watched forever.
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => {
      refetch.current.refetchState();
      refetch.current.refetchLatest();
      setTick((value) => value + 1);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [watching]);

  useEffect(() => {
    if (!watch) return;
    if (latestId && latestId !== watch.from) {
      setWatch(undefined);
      setNotice((current) => (current === 'started' ? 'finished' : current));
      // The history list and the health chart show the new run too.
      dispatch(
        dataProductApi.util.invalidateTags([
          { type: 'ValidationHistory', id: dataProductId },
        ])
      );
    } else if (state && !state.running && Date.now() - watch.at > GIVE_UP_MS) {
      setWatch(undefined);
      setNotice((current) => (current === 'started' ? 'notCompleted' : null));
    }
  }, [latestId, state, watch, tick, dispatch, dataProductId]);

  const run = async () => {
    setNotice(null);
    try {
      await startRun({ dataProductId }).unwrap();
      setWatch({ from: latestId ?? null, at: Date.now() });
      setNotice('started');
    } catch (error) {
      const code = (error as { data?: { code?: string } })?.data?.code;
      setNotice(
        CANNOT_START.includes(code as CannotStart)
          ? (code as CannotStart)
          : 'failedToStart'
      );
    }
  };

  return {
    canRun: Boolean(state?.can_run),
    running: starting || Boolean(watch) || Boolean(state?.running),
    notice,
    run,
  };
}

export function RunValidationButton({
  running,
  onRun,
}: {
  running: boolean;
  onRun: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="outline"
      size="sm"
      icon={RefreshCw}
      loading={running}
      disabled={running}
      onClick={onRun}
      data-testid="run-validation"
    >
      {running
        ? t('dataProductDetails.quality.run.running')
        : t('dataProductDetails.quality.run.button')}
    </Button>
  );
}

const IS_PROBLEM: Record<RunNotice, boolean> = {
  started: false,
  finished: false,
  notCompleted: true,
  failedToStart: true,
  NO_CONTRACT: true,
  NO_DATA: true,
  VALIDATION_RUNNING: false,
};

export function RunValidationNotice({ notice }: { notice: RunNotice | null }) {
  const { t } = useTranslation();
  if (!notice) return null;
  return (
    <p
      role="status"
      data-testid="run-validation-notice"
      className={`text-sm ${IS_PROBLEM[notice] ? 'text-red-600' : 'text-muted'}`}
    >
      {t(`dataProductDetails.quality.run.notice.${notice}`)}
    </p>
  );
}
