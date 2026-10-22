import { useEffect, useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { useGetTestRunQuery } from '../pipeline';

const POLL_MS = 1000;

/** Follow a test run until it has an outcome. Each new ``runId`` starts polling again. */
export function useTestRunResult(runId: string | null) {
  const [polling, setPolling] = useState(false);
  useEffect(() => {
    setPolling(!!runId);
  }, [runId]);
  // currentData, not data: data keeps the previous run's result while the
  // next one loads, which would end the polling straight away.
  const { currentData: state, isError: lost } = useGetTestRunQuery(
    runId ?? skipToken,
    { pollingInterval: polling ? POLL_MS : 0 }
  );
  const finished =
    !!state && state.status !== 'waiting' && state.status !== 'running';
  // A run the backend can't find never finishes: stop asking.
  useEffect(() => {
    if (finished || lost) setPolling(false);
  }, [finished, lost]);
  return { state: runId ? state : undefined, lost, finished };
}
