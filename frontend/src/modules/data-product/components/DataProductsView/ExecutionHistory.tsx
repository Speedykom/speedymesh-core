import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import type { TFunction } from 'i18next';
import { TfiReload } from 'react-icons/tfi';
import {
  FaExclamationCircle,
  FaRedo,
  FaChevronDown,
  FaSearch,
  FaTimes,
  FaClock,
  FaPlay,
  FaPause,
  FaHistory,
  FaTerminal,
  FaLock,
} from 'react-icons/fa';
import { MdSchedule, MdPlayArrow } from 'react-icons/md';
import { HiOutlineHashtag } from 'react-icons/hi';
import {
  useGetProcessHistoryByIdQuery,
  useGetProcessHistoryTasksbyIdQuery,
  useRunProcessByIdMutation,
  useCancelProcessRunMutation,
  useToggleProcessStatusMutation,
  useGetProcessQuery,
  useGetDagByIdQuery,
  useGetTaskLogQuery,
} from '../../../process/process';
import { DagRun } from '@/modules/process/interface';
import Pagination from '@/common/components/ui/Pagination';
import { PageLoader } from '@/common/components/ui/PageLoader';
import CopyLogsButton from './CopyLogsButton';
import { executionStepKey } from '../../utils/execution-steps';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Button from '@/common/components/ui/Button';
import { Status } from '@/common/components/ui/Status';
import { formatSchedule, NO_SCHEDULE_LABEL } from '@/common/utils/schedule';

const PAGE_SIZE = 5;
const SEARCH_FETCH_LIMIT = 100;

// Airflow only knows a process chain once it has parsed the DAG file the
// wizard wrote, which takes from seconds to a few minutes. Until then the
// backend cannot confirm the owner and answers 403. That denial is correct
// and stays (fail closed); for the owner of a product created minutes ago the
// tab presents it as "still being set up" and retries on its own, until
// DAG_SETUP_GRACE_MS after the creation only, so a denial that is real still
// ends in the error (SPEED-1946).
export const DAG_SETUP_RETRY_MS = 10_000;
export const DAG_SETUP_GRACE_MS = 5 * 60_000;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const formatDuration = (
  t: TFunction,
  startDate?: string,
  endDate?: string,
  state?: string
) => {
  if (!startDate) return null;
  const start = new Date(startDate).getTime();
  const end = endDate ? new Date(endDate).getTime() : Date.now();
  const diffMs = Math.max(0, end - start);
  const totalSecs = Math.floor(diffMs / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  const hours = Math.floor(mins / 60);
  const str =
    hours > 0
      ? `${hours}h ${mins % 60}m ${secs}s`
      : mins > 0
        ? `${mins}m ${secs}s`
        : `${totalSecs}s`;
  return state === 'running' ? `${str} ${t('dataProductExecution.live')}` : str;
};

const formatRelativeTime = (t: TFunction, dateStr?: string | null): string => {
  if (!dateStr) return '';
  const target = new Date(dateStr).getTime();
  const diffMs = target - Date.now();

  // Past date → "X ago"
  if (diffMs < 0) {
    const abs = Math.abs(diffMs);
    const mins = Math.floor(abs / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    if (days >= 1)
      return t('dataProductExecution.time.daysAgo', { count: days });
    if (hours >= 1)
      return t('dataProductExecution.time.hoursAgo', { count: hours });
    if (mins >= 1)
      return t('dataProductExecution.time.minutesAgo', { count: mins });
    return t('dataProductExecution.time.justNow');
  }

  // Future date → "in X"
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays >= 1)
    return t('dataProductExecution.time.inDays', { count: diffDays });
  if (diffHours >= 1)
    return t('dataProductExecution.time.inHoursMinutes', {
      hours: diffHours,
      minutes: diffMins % 60,
    });
  if (diffMins >= 1)
    return t('dataProductExecution.time.inMinutes', { count: diffMins });
  return t('dataProductExecution.time.soon');
};

// ─── Status config ────────────────────────────────────────────────────────────

const statusLabel = (t: TFunction, state: string | null | undefined) =>
  state ? t(`dataProduct.status.${state}`, { defaultValue: state }) : undefined;

// The plain name of a step, or its own name when nobody has given it one.
const stepLabel = (t: TFunction, taskId: string) => {
  const key = executionStepKey(taskId);
  return key
    ? t(`dataProductExecution.steps.${key}`, { defaultValue: taskId })
    : taskId;
};

// ─── TaskLogsPanel ───────────────────────────────────────────────────────────

function TaskLogsPanel({
  dagId,
  dagRunId,
  taskId,
}: {
  dagId: string;
  dagRunId: string;
  taskId: string;
}) {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useGetTaskLogQuery({
    dag_id: dagId,
    dag_run_id: dagRunId,
    task_id: taskId,
  });

  if (isLoading)
    return (
      <div className="flex items-center gap-2 py-3 px-4 text-gray-400 text-xs">
        <TfiReload size={12} className="animate-spin" />
        {t('dataProductExecution.log') || 'Log'}…
      </div>
    );
  if (isError)
    return (
      <div className="py-3 px-4 text-red-500 text-xs">
        {t('dataProductExecution.errorLoadingHistory') ||
          'Failed to load logs.'}
      </div>
    );

  const log = data?.log ?? '';

  return (
    <div className="bg-gray-900 rounded-md mx-4 my-2 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700">
        <span className="text-xs font-mono text-gray-400">
          {t('dataProductExecution.logDetails') || 'Log — '}
          {stepLabel(t, taskId)}
          {executionStepKey(taskId) && ` (${taskId})`}
        </span>
        {log && <CopyLogsButton logs={log} />}
      </div>
      <pre className="px-3 py-3 text-xs text-gray-200 font-mono whitespace-pre-wrap max-h-72 overflow-y-auto leading-relaxed">
        {log || (
          <span className="text-gray-500 italic">
            {t('dataProductExecution.noSteps') || 'No log output.'}
          </span>
        )}
      </pre>
    </div>
  );
}

// ─── ExecutionRow ─────────────────────────────────────────────────────────────

function ExecutionRow({
  run,
  runLabel,
  dagId,
  onRerun,
  onCancel,
  rerunningId,
  cancellingId,
  canOperate,
}: {
  run: DagRun;
  runLabel: string;
  dagId: string;
  onRerun: (dagRunId: string) => void;
  onCancel: (dagRunId: string) => void;
  rerunningId: string | null;
  cancellingId: string | null;
  canOperate: boolean;
}) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();
  const [expanded, setExpanded] = useState(false);
  const [openLogsTaskId, setOpenLogsTaskId] = useState<string | null>(null);
  const duration = formatDuration(t, run.start_date, run.end_date, run.state);
  const isRerunningThis = rerunningId === run.dag_run_id;
  const isCancellingThis = cancellingId === run.dag_run_id;

  const { data: stepsData, isLoading: stepsLoading } =
    useGetProcessHistoryTasksbyIdQuery(
      { dag_id: dagId, dag_run_id: run.dag_run_id },
      { skip: !expanded }
    );
  const tasks = [...(stepsData?.tasks ?? [])].sort((a, b) => {
    if (!a.start_date && !b.start_date) return 0;
    if (!a.start_date) return 1;
    if (!b.start_date) return -1;
    return new Date(a.start_date).getTime() - new Date(b.start_date).getTime();
  });

  return (
    <div className="rounded-lg bg-white overflow-hidden transition-all hover:shadow-md border border-gray-200">
      <div
        className="flex items-center gap-3 px-4 py-3.5 cursor-pointer hover:bg-primary/5 transition-colors select-none group/row"
        onClick={() => setExpanded((e) => !e)}
      >
        <span className="font-semibold text-gray-800 text-sm w-24 shrink-0 font-mono tracking-tight">
          {runLabel}
        </span>
        <Status
          status={run.state}
          label={statusLabel(t, run.state)}
          className="shrink-0"
        />
        <span className="text-xs text-gray-500 shrink-0">
          {formatDateTime(run.start_date)}
        </span>
        {duration && (
          <>
            <span className="text-gray-200 shrink-0">·</span>
            <span className="text-xs text-gray-400 shrink-0">{duration}</span>
          </>
        )}
        <div className="flex-1" />
        <span className="text-xs text-gray-400 shrink-0 flex items-center gap-1">
          {run.run_type === 'manual' ? (
            <>
              <MdPlayArrow size={13} />
              {t('dataProductExecution.manual') || 'Manual'}
            </>
          ) : (
            <>
              <MdSchedule size={13} />
              {t('dataProductExecution.scheduled') || 'Scheduled'}
            </>
          )}
        </span>
        {canOperate && run.state === 'queued' && (
          <Button
            variant="outline-danger"
            size="sm"
            icon={FaTimes}
            loading={isCancellingThis}
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              onCancel(run.dag_run_id);
            }}
            className="shrink-0"
          >
            {isCancellingThis
              ? t('dataProductExecution.cancelling') || 'Cancelling...'
              : t('buttons.cancel') || 'Cancel'}
          </Button>
        )}
        {canOperate && (
          <Button
            variant="primary"
            size="sm"
            icon={FaRedo}
            loading={isRerunningThis}
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              onRerun(run.dag_run_id);
            }}
            className="shrink-0"
          >
            {isRerunningThis
              ? t('dataProductExecution.running') || 'Running...'
              : t('dataProductExecution.rerun') || 'Rerun'}
          </Button>
        )}
        <motion.span
          animate={{ rotate: expanded ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className={`shrink-0 transition-colors ${expanded ? 'text-primary' : 'text-gray-400 group-hover/row:text-primary'}`}
        >
          <FaChevronDown size={11} />
        </motion.span>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 bg-gray-50/30">
          {stepsLoading ? (
            <div className="flex items-center justify-center py-6">
              <TfiReload size={20} className="animate-spin text-primary" />
            </div>
          ) : tasks.length === 0 ? (
            <div className="flex items-center justify-center py-6 text-gray-400 text-sm">
              {t('dataProductExecution.noSteps') ||
                'No task details available.'}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="px-6 py-2 text-left text-xs font-semibold text-gray-400 w-12">
                    #
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-400">
                    {t('dataProductExecution.task') || 'Task'}
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-400">
                    {t('dataProductExecution.status') || 'Status'}
                  </th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-gray-400">
                    {t('dataProductExecution.executionDate') || 'Started At'}
                  </th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {tasks.map((task, i) => (
                  <React.Fragment key={task.task_id}>
                    <tr className="hover:bg-white/70 transition-colors">
                      <td className="px-6 py-2.5 text-gray-400 text-xs">
                        {i + 1}
                      </td>
                      <td
                        className="px-4 py-2.5 font-medium text-gray-700"
                        title={task.task_id}
                      >
                        {stepLabel(t, task.task_id)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Status
                          status={task.state}
                          label={statusLabel(t, task.state)}
                        />
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 text-xs">
                        {task.start_date
                          ? formatDateTime(task.start_date)
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {canOperate && (
                          <button
                            onClick={() =>
                              setOpenLogsTaskId((prev) =>
                                prev === task.task_id ? null : task.task_id
                              )
                            }
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors ${
                              openLogsTaskId === task.task_id
                                ? 'bg-gray-800 text-white border-gray-800'
                                : 'border-gray-200 text-gray-600 bg-white hover:bg-gray-50'
                            }`}
                          >
                            <FaTerminal size={10} />
                            {t('dataProductExecution.log') || 'Logs'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {canOperate && openLogsTaskId === task.task_id && (
                      <tr>
                        <td colSpan={5} className="bg-gray-50/30">
                          <TaskLogsPanel
                            dagId={dagId}
                            dagRunId={run.dag_run_id}
                            taskId={task.task_id}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}

// ─── ExecutionHistory ─────────────────────────────────────────────────────────

type StateFilter = 'all' | 'success' | 'failed' | 'running' | 'queued';

const FILTERS: StateFilter[] = [
  'all',
  'success',
  'failed',
  'running',
  'queued',
];

function ExecutionHistory({
  dagId,
  isOwner = false,
  createdAt = null,
}: {
  dagId: string;
  isOwner?: boolean;
  // The product's exact creation time (ISO 8601), or null when unknown.
  createdAt?: string | null;
}) {
  const { t } = useTranslation();
  const { formatDate, formatDateTime } = useDateFormat();

  const [page, setPage] = useState(1);
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [rerunningId, setRerunningId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);
  const [isRunningNow, setIsRunningNow] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [runProcessById] = useRunProcessByIdMutation();
  const [cancelProcessRun] = useCancelProcessRunMutation();
  const [toggleProcessStatus] = useToggleProcessStatusMutation();
  const {
    data: dagSummary,
    isError: summaryFailed,
    isFetching: summaryFetching,
    refetch: refetchDagSummary,
  } = useGetDagByIdQuery(dagId, { skip: !dagId });
  // Status and controls show only once the summary has loaded.
  const summaryReady = !!dagSummary && !summaryFailed;
  const canOperate = summaryReady && dagSummary?.can_operate === true;
  const { data: processData, refetch: refetchDag } = useGetProcessQuery(dagId, {
    skip: !dagId || !canOperate,
  });
  const dagDetails = processData?.dags?.find((dag) => dag.dag_id === dagId);

  // Read `is_paused`, not `status`: the list and the retrieve endpoints put
  // opposite meanings in `status`.
  const isPaused = dagSummary?.is_paused ?? false;
  const isActive = summaryReady && !isPaused;
  const nextRun = dagSummary?.next_dagrun ?? null;
  const scheduleLabel = summaryReady
    ? formatSchedule(dagSummary?.schedule, t)
    : NO_SCHEDULE_LABEL;

  // A DAG scheduled for a future start date cannot be run yet: the backend
  // refuses the trigger instead of letting Airflow report a false "success"
  // with zero task instances. Disabling the button up front keeps that
  // refusal from being the first the user hears of it.
  const startDate = dagDetails?.start_date
    ? new Date(dagDetails.start_date)
    : null;
  const notYetStarted =
    !!startDate && !isNaN(startDate.getTime()) && startDate > new Date();
  const startDateLabel = notYetStarted ? formatDate(startDate) : null;
  const notYetStartedMessage = startDateLabel
    ? t('dataProductExecution.notYetStartedBanner', { date: startDateLabel }) ||
      `This data product's first run is scheduled for ${startDateLabel}. It can't be run before then.`
    : '';

  // Separate query for stats (latest run + unfiltered total)
  const { data: statsData, refetch: refetchStats } =
    useGetProcessHistoryByIdQuery(
      { dag_id: dagId, limit: 1, offset: 0 },
      { skip: !dagId }
    );
  const latestRun = statsData?.dag_runs?.[0];
  const totalRuns = statsData?.total_entries ?? 0;

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const isSearching = searchTerm.length > 0;

  const { data, isLoading, isError, isSuccess, error, refetch } =
    useGetProcessHistoryByIdQuery(
      {
        dag_id: dagId,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        ...(stateFilter !== 'all' ? { state: stateFilter } : {}),
      },
      { skip: isSearching }
    );

  const { data: searchData, isFetching: searchFetching } =
    useGetProcessHistoryByIdQuery(
      { dag_id: dagId, limit: SEARCH_FETCH_LIMIT, offset: 0 },
      { skip: !isSearching }
    );

  const filteredRuns = isSearching
    ? (searchData?.dag_runs ?? []).filter((run, i) => {
        const label = `run-${String((searchData?.total_entries ?? 0) - i).padStart(4, '0')}`;
        const term = searchTerm.toLowerCase();
        return (
          label.includes(term) ||
          formatDateTime(run.start_date).includes(term) ||
          run.run_type?.toLowerCase().includes(term) ||
          run.state.toLowerCase().includes(term)
        );
      })
    : [];

  const runs = isSearching
    ? filteredRuns.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
    : (data?.dag_runs ?? []);

  const totalEntries = isSearching
    ? filteredRuns.length
    : (data?.total_entries ?? 0);
  const globalOffset = (page - 1) * PAGE_SIZE;
  const trueTotal = isSearching
    ? (searchData?.total_entries ?? 0)
    : (data?.total_entries ?? 0);
  const runLabelOffset = isSearching ? 0 : globalOffset;

  const refetchAll = () => {
    refetch();
    refetchStats();
    refetchDagSummary();
    if (canOperate) refetchDag();
  };

  // ── DAG not parsed yet (SPEED-1946) ──────────────────────────────────────
  // Only a product created in the last few minutes can be waiting for
  // Airflow. The same 403 on an older product (a deleted DAG, an owner
  // mismatch, Airflow down) is a real error and shows as one. The wait ends
  // DAG_SETUP_GRACE_MS after the product was created, however late the tab
  // is opened, so it never starts again on a later visit.
  const createdMs = createdAt ? Date.parse(createdAt) : NaN;
  const setupDeadline = Number.isNaN(createdMs)
    ? null
    : createdMs + DAG_SETUP_GRACE_MS;
  const errorStatus = isError ? (error as any)?.status : undefined;
  // Sticky on purpose: every retry briefly puts the query back into loading,
  // and without this the tab would flash the loader or the full view every
  // few seconds while it waits.
  const [dagSetupWaiting, setDagSetupWaiting] = useState(false);
  const [dagSetupTimedOut, setDagSetupTimedOut] = useState(false);
  // The page keeps this component mounted when it moves to another product,
  // so the wait of the previous one must not carry over.
  const [dagSetupFor, setDagSetupFor] = useState(dagId);
  if (dagSetupFor !== dagId) {
    setDagSetupFor(dagId);
    setDagSetupWaiting(false);
    setDagSetupTimedOut(false);
  }
  const deniedWhileSettingUp =
    isOwner &&
    setupDeadline !== null &&
    Date.now() < setupDeadline &&
    !isSearching &&
    errorStatus === 403 &&
    !dagSetupTimedOut;
  const awaitingDag = dagSetupWaiting || deniedWhileSettingUp;

  useEffect(() => {
    if (!dagSetupWaiting) {
      if (deniedWhileSettingUp) setDagSetupWaiting(true);
      return;
    }
    // Any answer other than the 403 ends the wait: a success shows the tab,
    // and another error is handled by the branches below.
    if (isSuccess || (isError && errorStatus !== 403)) {
      setDagSetupWaiting(false);
    }
  }, [dagSetupWaiting, deniedWhileSettingUp, isSuccess, isError, errorStatus]);

  const refetchAllRef = useRef(refetchAll);
  refetchAllRef.current = refetchAll;

  useEffect(() => {
    if (!dagSetupWaiting || setupDeadline === null) return;
    const timer = setInterval(() => {
      if (Date.now() >= setupDeadline) {
        setDagSetupTimedOut(true);
        setDagSetupWaiting(false);
        return;
      }
      refetchAllRef.current();
    }, DAG_SETUP_RETRY_MS);
    return () => clearInterval(timer);
  }, [dagSetupWaiting, setupDeadline]);

  const showFeedback = (
    type: 'success' | 'error',
    message: string,
    autoRefetch = true
  ) => {
    setFeedback({ type, message });
    if (autoRefetch)
      setTimeout(() => {
        setFeedback(null);
        refetchAll();
      }, 2500);
  };

  const handleToggleStatus = async () => {
    setIsTogglingStatus(true);
    setFeedback(null);
    const response = await toggleProcessStatus(dagId);
    setIsTogglingStatus(false);
    if ('error' in response) {
      showFeedback('error', t('dataProductExecution.statusUpdateError'), false);
    } else {
      showFeedback(
        'success',
        isActive
          ? t('dataProductExecution.processPaused')
          : t('dataProductExecution.processResumed')
      );
    }
  };

  const handleRunNow = async () => {
    setIsRunningNow(true);
    setFeedback(null);
    const response = await runProcessById(dagId);
    setIsRunningNow(false);
    if ('error' in response) {
      const errData = (response.error as any)?.data;
      showFeedback(
        'error',
        errData?.message ||
          errData?.status ||
          errData?.detail ||
          t('dataProductExecution.runError'),
        false
      );
    } else {
      showFeedback(
        'success',
        t('dataProductExecution.runSuccess') || 'Run triggered successfully.'
      );
    }
  };

  const handleCancel = async (dag_run_id: string) => {
    setCancellingId(dag_run_id);
    setFeedback(null);
    const response = await cancelProcessRun({ dag_id: dagId, dag_run_id });
    setCancellingId(null);
    if ('error' in response) {
      const errData = (response.error as any)?.data;
      showFeedback(
        'error',
        errData?.status ||
          errData?.detail ||
          t('dataProductExecution.cancelError'),
        false
      );
    } else {
      showFeedback(
        'success',
        t('dataProductExecution.cancelSuccess') || 'Run cancelled.'
      );
    }
  };

  const handleRerun = async (dag_run_id: string) => {
    setRerunningId(dag_run_id);
    setFeedback(null);
    const response = await runProcessById(dagId);
    setRerunningId(null);
    if ('error' in response) {
      const errData = (response.error as any)?.data;
      showFeedback(
        'error',
        errData?.message ||
          errData?.status ||
          errData?.detail ||
          t('dataProductExecution.rerunError') ||
          'Failed.',
        false
      );
    } else {
      showFeedback(
        'success',
        t('dataProductExecution.rerunSuccess') || 'Rerun triggered.'
      );
    }
  };

  const handleFilterChange = (filter: StateFilter) => {
    setStateFilter(filter);
    setPage(1);
  };
  const handleClearSearch = () => {
    setSearchInput('');
    setSearchTerm('');
    setPage(1);
  };

  const loading = isSearching ? searchFetching : isLoading;

  if (awaitingDag) {
    return (
      <EmptyState
        icon={FaClock}
        title={
          t('dataProductExecution.settingUpTitle') ||
          'Setting up the execution schedule'
        }
        description={
          t('dataProductExecution.settingUpDesc') ||
          'This data product was just created and its schedule is still being registered. This can take a minute; this tab refreshes on its own.'
        }
      />
    );
  }

  if (!isSearching && isLoading) {
    return (
      <div className="flex items-center justify-center h-40">
        <PageLoader />
      </div>
    );
  }

  if (!isSearching && isError) {
    const status = (error as any)?.status;
    // Only the DAG owner and the product's consumers and owners may read the
    // runs. Anyone else who reaches this tab gets the refusal explained
    // instead of shown as a failure (SPEED-1966). An owner is allowed to read
    // them, so an owner's 403 (setup wait over, DAG missing) is a real error
    // and falls through to the error below (SPEED-1946).
    if (status === 403 && !isOwner) {
      return (
        <EmptyState
          icon={FaLock}
          title={
            t('dataProductExecution.runsRestrictedTitle') ||
            'Runs are visible to consumers and owners'
          }
          description={
            t('dataProductExecution.runsRestrictedDesc') ||
            "Only this data product's consumers and owners can see its runs. Its schedule is shown at the top of the page."
          }
        />
      );
    }
    // 500 most likely means no Airflow DAG exists for this data product yet.
    // Show a friendly empty state instead of a generic error banner.
    if (status === 500 || status === 404) {
      return (
        <EmptyState
          icon={FaHistory}
          title={
            t('dataProductExecution.noExecutionsTitle') || 'No executions yet'
          }
          description={
            t('dataProductExecution.rerunError') ||
            'No pipeline is configured for this data product. Attach a pipeline to start tracking executions.'
          }
        />
      );
    }
    return (
      <div className="flex items-center justify-center gap-2 h-40 text-red-500 text-sm">
        <FaExclamationCircle />
        {t('dataProductExecution.errorLoadingHistory') ||
          'Failed to load execution history.'}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* ── Control card ───────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        {/* Row 1: status + feedback + actions */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-gray-100">
          {summaryFailed ? (
            <span className="inline-flex items-center gap-1.5 text-[13px] text-red-500">
              <FaExclamationCircle />
              {t('dataProductExecution.statusLoadError') ||
                'Could not load the status of this schedule.'}
            </span>
          ) : summaryReady ? (
            <span
              className={`inline-flex items-center gap-1.5 text-[13px] font-semibold px-3 py-1 rounded-full ring-1 ring-inset ${
                isActive
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/30'
                  : 'bg-amber-50 text-amber-700 ring-amber-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-amber-400'}`}
              />
              {isActive
                ? t('dataProductExecution.active') || 'Active'
                : t('dataProductExecution.paused') || 'Paused'}
            </span>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {feedback && (
              <span
                className={`text-xs ${feedback.type === 'error' ? 'text-red-500' : 'text-emerald-600'}`}
              >
                {feedback.message}
              </span>
            )}
            {summaryFailed && (
              <Button
                variant="neutral"
                icon={TfiReload}
                loading={summaryFetching}
                onClick={() => refetchDagSummary()}
              >
                {t('buttons.retry') || 'Retry'}
              </Button>
            )}
            {summaryReady && !canOperate && (
              <span className="text-xs text-gray-500">
                {t('dataProductExecution.readOnlyNote') ||
                  'Only the person who set up this schedule can run, pause or cancel it, or read its logs.'}
              </span>
            )}
            {canOperate && (
              <>
                <Button
                  variant="primary"
                  icon={FaPlay}
                  loading={isRunningNow}
                  onClick={handleRunNow}
                  disabled={isTogglingStatus || notYetStarted}
                  title={
                    notYetStarted
                      ? t('dataProductExecution.notYetStarted') ||
                        'This data product cannot run before its scheduled start date.'
                      : undefined
                  }
                >
                  {isRunningNow
                    ? t('dataProductExecution.running') || 'Running...'
                    : t('dataProductExecution.run') || 'Run Now'}
                </Button>
                <Button
                  variant="neutral"
                  icon={isActive ? FaPause : FaPlay}
                  loading={isTogglingStatus}
                  onClick={handleToggleStatus}
                  disabled={isRunningNow}
                >
                  {isActive
                    ? t('dataProductExecution.pause') || 'Pause'
                    : t('dataProductExecution.resume') || 'Resume'}
                </Button>
              </>
            )}
          </div>
        </div>

        {notYetStarted && (
          <div className="flex items-center gap-2 px-5 py-2.5 bg-amber-50 border-b border-amber-100 text-amber-800 text-xs">
            <FaClock size={12} className="shrink-0" />
            <span>{notYetStartedMessage}</span>
          </div>
        )}

        {/* Row 2: stat cards */}
        <div className="grid grid-cols-4 divide-x divide-gray-100">
          {/* Schedule */}
          <div className="px-5 py-4 flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
              <MdSchedule size={13} />
              {t('dataProductExecution.schedule') || 'Schedule'}
            </span>
            <span className="text-[14px] font-semibold text-gray-800 font-mono">
              {scheduleLabel}
            </span>
          </div>

          {/* Last run */}
          <div className="px-5 py-4 flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
              <FaHistory size={11} />
              {t('dataProductExecution.lastRun') || 'Last run'}
            </span>
            {latestRun ? (
              <div className="flex items-center gap-2 flex-wrap">
                <Status
                  status={latestRun.state}
                  label={statusLabel(t, latestRun.state)}
                />
                <span className="text-[13px] text-gray-500">
                  {formatRelativeTime(t, latestRun.start_date)}
                </span>
              </div>
            ) : (
              <span className="text-[13px] text-gray-400">—</span>
            )}
          </div>

          {/* Next run */}
          <div className="px-5 py-4 flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
              <FaClock size={11} />
              {t('dataProductExecution.nextRun') || 'Next run'}
            </span>
            <span className="text-[13px] font-medium text-gray-700">
              {isActive && nextRun ? formatDateTime(nextRun) : '—'}
            </span>
          </div>

          {/* Total runs */}
          <div className="px-5 py-4 flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 uppercase tracking-wide">
              <HiOutlineHashtag size={13} />
              {t('dataProductExecution.totalRuns') || 'Total runs'}
            </span>
            <span className="text-[22px] font-bold text-gray-800 leading-none">
              {totalRuns}
              <span className="text-[13px] font-normal text-gray-400 ml-1.5">
                {totalRuns === 1
                  ? t('dataProductExecution.runSingular')
                  : t('dataProductExecution.runPlural')}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* ── Toolbar: title + search + filters ──────────────────────────────── */}
      <div className="flex items-center gap-3 flex-wrap">
        <h2 className="text-base font-semibold text-gray-800 mr-1">
          {t('dataProductExecution.executionHistory') || 'Execution History'}
        </h2>

        <div className="flex items-center gap-2 ml-auto flex-wrap">
          <div className="relative group">
            <FaSearch
              size={13}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within:text-primary pointer-events-none transition-colors"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                t('dataProductExecution.searchPlaceholder') || 'Search runs…'
              }
              className="w-48 pl-9 pr-9 py-1.5 text-sm border border-gray-200 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary bg-gray-50 focus:bg-white text-gray-700 placeholder-gray-400 transition-all duration-150"
            />
            {searchInput && (
              <button
                onClick={handleClearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 flex items-center justify-center rounded-full bg-gray-300 hover:bg-gray-400 text-white transition-colors"
              >
                <FaTimes size={8} />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label={t('dataProductExecution.filterByStatus')}
            className="flex items-center rounded-lg border border-gray-200 overflow-hidden"
          >
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => handleFilterChange(f)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors border-r last:border-r-0 border-gray-200 ${
                  stateFilter === f
                    ? 'bg-primary text-white'
                    : 'bg-white text-gray-600 hover:bg-primary/5 hover:text-primary'
                }`}
              >
                {t(`dataProductExecution.filters.${f}`)}
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="sm"
            icon={TfiReload}
            loading={loading}
            aria-label={t('buttons.refresh')}
            onClick={refetchAll}
            title={t('buttons.refresh')}
          />
        </div>
      </div>

      {/* ── Run list ─────────────────────────────────────────────────────────── */}
      {loading && isSearching ? (
        <div className="flex items-center justify-center h-20">
          <TfiReload size={24} className="animate-spin text-primary" />
        </div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon={isSearching ? FaSearch : FaHistory}
          title={
            isSearching
              ? t('dataProductExecution.noRunsMatch', { term: searchTerm })
              : stateFilter !== 'all'
                ? t('dataProductExecution.noRunsWithStatus', {
                    status: t(`dataProductExecution.filters.${stateFilter}`),
                  })
                : t('dataProductExecution.noExecutionsTitle') ||
                  'No executions yet'
          }
          description={
            isSearching
              ? t('dataProductExecution.tryDifferentKeyword')
              : stateFilter !== 'all'
                ? t('dataProductExecution.noRunsWithStatusDesc', {
                    status: t(`dataProductExecution.filters.${stateFilter}`),
                  })
                : notYetStarted
                  ? notYetStartedMessage
                  : !canOperate
                    ? undefined
                    : t('dataProductExecution.noExecutionsDesc') ||
                      'Click Run Now above to trigger the first execution of this data product.'
          }
        >
          {isSearching || stateFilter !== 'all' ? (
            <Button
              variant="primary"
              size="lg"
              onClick={
                isSearching
                  ? handleClearSearch
                  : () => handleFilterChange('all')
              }
            >
              {isSearching
                ? t('dataProductExecution.clearSearch')
                : t('dataProductExecution.showAllRuns')}
            </Button>
          ) : !canOperate ? null : (
            <Button
              variant="primary"
              size="lg"
              icon={FaPlay}
              loading={isRunningNow}
              onClick={handleRunNow}
              disabled={notYetStarted}
              title={
                notYetStarted
                  ? t('dataProductExecution.notYetStarted') ||
                    'This data product cannot run before its scheduled start date.'
                  : undefined
              }
            >
              {t('dataProductExecution.run') || 'Run Now'}
            </Button>
          )}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          {runs.map((run, index) => (
            <ExecutionRow
              key={run.dag_run_id}
              run={run}
              runLabel={`run-${String(trueTotal - runLabelOffset - index).padStart(4, '0')}`}
              dagId={dagId}
              onRerun={handleRerun}
              onCancel={handleCancel}
              rerunningId={rerunningId}
              cancellingId={cancellingId}
              canOperate={canOperate}
            />
          ))}
        </div>
      )}

      {/* ── Pagination ───────────────────────────────────────────────────────── */}
      <Pagination
        currentPage={page}
        totalItems={totalEntries}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
      />
    </div>
  );
}

export default ExecutionHistory;
