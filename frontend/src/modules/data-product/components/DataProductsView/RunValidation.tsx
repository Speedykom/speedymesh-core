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
import type { ValidationResult } from '@/modules/data-product/interface';

// While a run is under way the page asks every few seconds, and stops once
// the new result is in.
const POLL_MS = 3000;
// A run seen stopped for this long without a new result did not complete.
const GIVE_UP_MS = 10000;

const CANNOT_START = [
  'NO_CONTRACT',
  'NO_DATA',
  'VALIDATION_RUNNING',
  'OTHER_PRODUCT_RUNNING',
] as const;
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
  latest: Pick<ValidationResult, 'id' | 'timestamp_start'> | null | undefined
) {
  const dispatch = useDispatch();
  const latestId = latest?.id;
  const latestStart = latest?.timestamp_start;
  // `startedAt` is when the run began, for the time shown under the bar.
  const [watch, setWatch] = useState<{
    from: string | null;
    startedAt: number;
  }>();
  const [notice, setNotice] = useState<RunNotice | null>(null);
  // Bumped by the timer, so the checks below run again on every poll.
  const [tick, setTick] = useState(0);

  const { data: state, refetch: refetchState } = useGetValidationRunStateQuery({
    dataProductId,
  });
  const { refetch: refetchLatest, isLoading: latestLoading } =
    useGetLatestValidationResultQuery({ dataProductId });
  const [startRun, { isLoading: starting }] = useStartValidationRunMutation();
  // The timer reads the latest refetch functions through a ref, so a new
  // function on a re-render never restarts it before its first tick.
  const refetch = useRef({ refetchState, refetchLatest });
  refetch.current = { refetchState, refetchLatest };
  // Another product on the same contract is being validated: this one waits.
  const busy = Boolean(state?.contract_busy) && !state?.running;
  // Asked every few seconds while a run is watched, or until the contract is free.
  const polling = Boolean(watch) || busy;
  // When the watched run was first seen stopped. Counted from then, not from
  // the run's start: a long run's result can land a poll after "not running".
  const stoppedSince = useRef<number | null>(null);

  // The result a finished run saved. The run reports "saving" until just
  // after its result is in, so "running" right then is the same run ending,
  // not a new one: it must not bring the bar back.
  const finishedWith = useRef<string | null>(null);
  if (state && !state.running) finishedWith.current = null;
  const stillEnding = Boolean(latestId) && latestId === finishedWith.current;

  useEffect(() => {
    // Only once the latest result is known: the run's end is a newer one, and
    // a result still loading would read as that end (a reload during a run).
    if (state?.running && !watch && !stillEnding && !latestLoading) {
      // A run already going, for example after a reload: the server says for
      // how long, so the time goes on from there instead of starting at 0.
      const now = Date.now();
      setWatch({
        // Reloaded in the run's last seconds, the latest result can already
        // be this run's own: then it is the run's end, not its starting point.
        from: isResultOf(latestStart, state.running_since)
          ? null
          : (latestId ?? null),
        startedAt: now - (state.running_seconds ?? 0) * 1000,
      });
    }
  }, [
    state?.running,
    state?.running_seconds,
    state?.running_since,
    watch,
    latestId,
    latestStart,
    stillEnding,
    latestLoading,
  ]);

  // Once the other product's run is over, its notice goes too.
  useEffect(() => {
    if (!busy) {
      setNotice((current) =>
        current === 'OTHER_PRODUCT_RUNNING' ? null : current
      );
    }
  }, [busy]);

  // A plain timer while a run is watched, rather than the query's polling: an
  // unchanged answer keeps the same object, so the checks below would not run
  // again, and a run that ended without a result would be watched forever.
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(() => {
      refetch.current.refetchState();
      refetch.current.refetchLatest();
      setTick((value) => value + 1);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [polling]);

  useEffect(() => {
    if (!watch) return;
    if (latestId && latestId !== watch.from) {
      finishedWith.current = latestId;
      setWatch(undefined);
      // Every run the bar was shown for says how it ended, also one found
      // already going after a reload or started by new data (SPEED-1885).
      setNotice('finished');
      // The history list and the health chart show the new run too.
      dispatch(
        dataProductApi.util.invalidateTags([
          { type: 'ValidationHistory', id: dataProductId },
        ])
      );
    } else if (state?.running) {
      stoppedSince.current = null;
    } else if (state) {
      stoppedSince.current ??= Date.now();
      if (Date.now() - stoppedSince.current > GIVE_UP_MS) {
        setWatch(undefined);
        setNotice('notCompleted');
      }
    }
  }, [latestId, state, watch, tick, dispatch, dataProductId]);

  const run = async () => {
    setNotice(null);
    try {
      await startRun({ dataProductId }).unwrap();
      const now = Date.now();
      stoppedSince.current = null;
      setWatch({ from: latestId ?? null, startedAt: now });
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
    running:
      starting ||
      Boolean(watch) ||
      busy ||
      (Boolean(state?.running) && !stillEnding),
    /** When the watched run began, or null when no run is watched. */
    startedAt: watch?.startedAt ?? null,
    /** The step the run reports, and how long this product's runs usually take. */
    step: (RUN_STEPS as readonly string[]).includes(state?.step ?? '')
      ? (state?.step as RunStep)
      : null,
    usualSeconds: state?.usual_seconds ?? null,
    notice: notice ?? (busy ? 'OTHER_PRODUCT_RUNNING' : null),
    run,
  };
}

/** Whether a result is the one a run saved: it started once the run had begun.
 * Both times are the server's, so the browser's clock does not matter. */
export function isResultOf(
  resultStart: string | null | undefined,
  runningSince: string | null | undefined
) {
  if (!resultStart || !runningSince) return false;
  const result = Date.parse(resultStart);
  const run = Date.parse(runningSince);
  return !Number.isNaN(result) && !Number.isNaN(run) && result >= run;
}

/** The time a run has been going, as the page writes it: "25 s", "1 min 5 s". */
export function formatElapsed(
  seconds: number,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  const whole = Math.max(0, Math.floor(seconds));
  if (whole < 60) {
    return t('dataProductDetails.quality.run.seconds', { seconds: whole });
  }
  return t('dataProductDetails.quality.run.minutes', {
    minutes: Math.floor(whole / 60),
    seconds: whole % 60,
  });
}

export const RUN_STEPS = ['preparing', 'checking', 'saving'] as const;
export type RunStep = (typeof RUN_STEPS)[number];

// Each step owns a part of the bar, so it never moves back and never fills up
// before the result is in.
const STEP_SPAN: Record<RunStep, [number, number]> = {
  preparing: [0, 10],
  checking: [10, 90],
  saving: [90, 97],
};
// Without past runs to go by, the checking part fills more and more slowly.
const UNKNOWN_PACE_SECONDS = 30;

/** How full the bar is while a run is going (SPEED-1885): the step the run
 * reports, and within "checking", the time so far against how long this
 * product's runs usually take. An estimate, so no number is shown. */
export function progressOf(
  step: RunStep | null,
  seconds: number,
  usualSeconds: number | null
) {
  const current = step ?? 'preparing';
  const [from, to] = STEP_SPAN[current];
  if (current !== 'checking') return { percent: from + (to - from) / 2 };
  const share = usualSeconds
    ? Math.min(seconds / usualSeconds, 1)
    : 1 - Math.exp(-seconds / UNKNOWN_PACE_SECONDS);
  return { percent: from + (to - from) * share };
}

/** A run is "taking longer than usual" only when it is both well over the
 * usual time and some seconds over it: a 2 s run is not slow next to a 1 s one. */
export function isSlow(seconds: number, usualSeconds: number) {
  return seconds > usualSeconds * 1.5 && seconds - usualSeconds >= 5;
}

/** While a run is going (SPEED-1885): a bar that fills by the real step and
 * the usual time, which step it is on, and how long it has been going. */
export function RunValidationProgress({
  startedAt,
  step,
  usualSeconds,
}: {
  startedAt: number;
  step: RunStep | null;
  usualSeconds: number | null;
}) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, (now - startedAt) / 1000);
  const current = step ?? 'preparing';
  const { percent } = progressOf(current, seconds, usualSeconds);
  const stepText = t('dataProductDetails.quality.run.stepOf', {
    number: RUN_STEPS.indexOf(current) + 1,
    total: RUN_STEPS.length,
    step: t(`dataProductDetails.quality.run.steps.${current}`),
  });
  const elapsed = t('dataProductDetails.quality.run.elapsed', {
    time: formatElapsed(seconds, t),
  });
  const usual = usualSeconds
    ? isSlow(seconds, usualSeconds)
      ? t('dataProductDetails.quality.run.longerThanUsual', {
          time: formatElapsed(usualSeconds, t),
        })
      : t('dataProductDetails.quality.run.usually', {
          time: formatElapsed(usualSeconds, t),
        })
    : null;

  return (
    <div
      className="flex flex-col gap-1.5"
      data-testid="run-validation-progress"
    >
      {/* Wraps on narrow screens rather than squeezing the step and the time. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
        <span
          className="font-medium text-ink"
          data-testid="run-validation-step"
        >
          {stepText}
        </span>
        <span
          className="text-muted tabular-nums"
          data-testid="run-validation-elapsed"
        >
          {usual ? `${elapsed} · ${usual}` : elapsed}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={t('dataProductDetails.quality.run.progressLabel')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        aria-valuetext={`${stepText}. ${elapsed}`}
        aria-busy="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200"
      >
        <span
          className="block h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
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
  OTHER_PRODUCT_RUNNING: false,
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
