import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStartSavedTestRunMutation } from '../pipeline';
import { useTestRunResult } from './useTestRunResult';

/** A test run of the saved pipeline ``name``, started from the Hop editor. */
export function useSavedPipelineTestRun(name: string) {
  const { t } = useTranslation();
  const [startSavedTestRun, { isLoading: starting }] =
    useStartSavedTestRunMutation();
  const [runId, setRunId] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { state, lost, finished } = useTestRunResult(runId);

  const start = async () => {
    setStartError(null);
    try {
      const started = await startSavedTestRun(name).unwrap();
      setRunId(started.id);
      setOpen(true);
    } catch (e: any) {
      setRunId(null);
      setStartError(e?.data?.message || t('pipeline.helper.couldNotStart'));
    }
  };

  return {
    start,
    started: !!runId,
    busy: starting || (!!runId && !finished && !lost),
    state,
    lost,
    finished,
    startError,
    open,
    close: () => setOpen(false),
  };
}

export type SavedPipelineTestRun = ReturnType<typeof useSavedPipelineTestRun>;
