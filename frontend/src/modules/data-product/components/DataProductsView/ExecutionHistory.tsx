import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { TfiReload } from 'react-icons/tfi';
import {
  FaCheckCircle,
  FaTimesCircle,
  FaSpinner,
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
  useGetTaskLogQuery,
} from '../../../process/process';
import { DagRun } from '@/modules/process/interface';
import { PageLoader } from '@/common/components/ui/PageLoader';
import CopyLogsButton from './CopyLogsButton';
import { EmptyState } from '@/common/components/ui/EmptyState';

const PAGE_SIZE = 5;
const SEARCH_FETCH_LIMIT = 100;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const formatDuration = (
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
  return state === 'running' ? `${str} (live)` : str;
};

const formatDateTime = (dateStr?: string) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
};

const formatRelativeTime = (dateStr?: string | null): string => {
  if (!dateStr) return '';
  const target = new Date(dateStr).getTime();
  const diffMs = target - Date.now();

  // Past date → "X ago"
  if (diffMs < 0) {
    const abs = Math.abs(diffMs);
    const mins = Math.floor(abs / 60000);
    const hours = Math.floor(mins / 60);
    const days = Math.floor(hours / 24);
    if (days >= 1) return `${days}d ago`;
    if (hours >= 1) return `${hours}h ago`;
    if (mins >= 1) return `${mins}m ago`;
    return 'just now';
  }

  // Future date → "in X"
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays >= 1) return `in ${diffDays}d`;
  if (diffHours >= 1) return `in ${diffHours}h ${diffMins % 60}m`;
  if (diffMins >= 1) return `in ${diffMins}m`;
  return 'soon';
};

const formatScheduleLabel = (interval: any): string => {
  const val: string = interval?.value ?? '';
  if (!val || val === 'None' || val === 'null' || val === 'none') return '—';
  return val;
};

const getVisiblePages = (currentPage: number, totalPages: number): number[] => {
  const maxVisible = 5;
  if (totalPages <= maxVisible)
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  let start = Math.max(1, currentPage - 2);
  let end = start + maxVisible - 1;
  if (end > totalPages) {
    end = totalPages;
    start = Math.max(1, end - maxVisible + 1);
  }
  return Array.from({ length: end - start + 1 }, (_, i) => start + i);
};

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<
  string,
  { dot: string; badge: string; label: string }
> = {
  success: {
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/30',
    label: 'Success',
  },
  failed: {
    dot: 'bg-red-500',
    badge: 'bg-red-50 text-red-700 ring-red-600/30',
    label: 'Failed',
  },
  running: {
    dot: 'bg-yellow-400 animate-pulse',
    badge: 'bg-yellow-50 text-yellow-700 ring-yellow-600/30',
    label: 'Running',
  },
  queued: {
    dot: 'bg-blue-400',
    badge: 'bg-blue-50 text-blue-700 ring-blue-600/30',
    label: 'Queued',
  },
};

const getStatusConfig = (state: string) =>
  STATUS_CONFIG[state] ?? {
    dot: 'bg-gray-300',
    badge: 'bg-gray-50 text-gray-600 ring-gray-400/30',
    label: state,
  };

const taskBadgeStyle = (state: string) =>
  ({
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/30',
    failed: 'bg-red-50 text-red-700 ring-red-600/30',
    running: 'bg-yellow-50 text-yellow-700 ring-yellow-600/30',
    queued: 'bg-blue-50 text-blue-700 ring-blue-600/30',
  })[state] ?? 'bg-gray-50 text-gray-600 ring-gray-400/30';

const TaskStatusIcon = ({ state }: { state: string }) => {
  switch (state) {
    case 'success':
      return <FaCheckCircle className="text-emerald-500 shrink-0" size={12} />;
    case 'failed':
      return <FaTimesCircle className="text-red-500 shrink-0" size={12} />;
    case 'running':
      return (
        <FaSpinner
          className="text-yellow-500 shrink-0 animate-spin"
          size={12}
        />
      );
    case 'queued':
      return <FaClock className="text-blue-400 shrink-0" size={12} />;
    default:
      return (
        <FaExclamationCircle className="text-gray-400 shrink-0" size={12} />
      );
  }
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
          {taskId}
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
}: {
  run: DagRun;
  runLabel: string;
  dagId: string;
  onRerun: (dagRunId: string) => void;
  onCancel: (dagRunId: string) => void;
  rerunningId: string | null;
  cancellingId: string | null;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [openLogsTaskId, setOpenLogsTaskId] = useState<string | null>(null);
  const cfg = getStatusConfig(run.state);
  const duration = formatDuration(run.start_date, run.end_date, run.state);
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
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${cfg.dot}`} />
        <span className="font-semibold text-gray-800 text-sm w-24 shrink-0 font-mono tracking-tight">
          {runLabel}
        </span>
        <span
          className={`text-xs font-medium px-2.5 py-0.5 rounded-full ring-1 ring-inset shrink-0 ${cfg.badge}`}
        >
          {cfg.label}
        </span>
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
        {run.state === 'queued' && (
          <button
            disabled={isCancellingThis}
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              onCancel(run.dag_run_id);
            }}
            className="inline-flex items-center gap-1.5 shrink-0 px-3 py-1.5 text-xs font-medium border border-red-200 text-red-600 bg-white rounded-md hover:bg-red-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <FaTimes
              size={9}
              className={isCancellingThis ? 'animate-spin' : ''}
            />
            {isCancellingThis
              ? t('dataProductExecution.cancelling') || 'Cancelling...'
              : t('dataProductExecution.cancel') || 'Cancel'}
          </button>
        )}
        <button
          disabled={isRerunningThis}
          onClick={(e: React.MouseEvent) => {
            e.stopPropagation();
            onRerun(run.dag_run_id);
          }}
          className="inline-flex items-center gap-1.5 shrink-0 px-3 py-1.5 text-xs font-medium bg-primary text-white rounded-md hover:bg-primary-600 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <FaRedo size={9} className={isRerunningThis ? 'animate-spin' : ''} />
          {isRerunningThis
            ? t('dataProductExecution.running') || 'Running...'
            : t('dataProductExecution.rerun') || 'Rerun'}
        </button>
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
                      <td className="px-4 py-2.5 font-medium text-gray-700">
                        {task.task_id}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full ring-1 ring-inset ${taskBadgeStyle(task.state)}`}
                        >
                          <TaskStatusIcon state={task.state} />
                          {task.state}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 text-xs">
                        {task.start_date
                          ? formatDateTime(task.start_date)
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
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
                      </td>
                    </tr>
                    {openLogsTaskId === task.task_id && (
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

const FILTERS: { key: StateFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'success', label: 'Success' },
  { key: 'failed', label: 'Failed' },
  { key: 'running', label: 'Running' },
  { key: 'queued', label: 'Queued' },
];

function ExecutionHistory({ dagId }: { dagId: string }) {
  const { t } = useTranslation();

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

  const { data: processData, refetch: refetchDag } = useGetProcessQuery(dagId, {
    skip: !dagId,
  });
  const dagDetails = processData?.dags?.[0];

  // Backend maps Airflow's is_paused → status (true = paused, false = active)
  const isPaused = dagDetails?.status ?? false;
  const isActive = !isPaused;
  const nextRun = dagDetails?.next_dagrun ?? null;
  const scheduleLabel = formatScheduleLabel(dagDetails?.schedule_interval);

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

  const { data, isLoading, isError, error, refetch } =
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
  const totalPages = Math.ceil(totalEntries / PAGE_SIZE);
  const globalOffset = (page - 1) * PAGE_SIZE;
  const trueTotal = isSearching
    ? (searchData?.total_entries ?? 0)
    : (data?.total_entries ?? 0);
  const runLabelOffset = isSearching ? 0 : globalOffset;

  const refetchAll = () => {
    refetch();
    refetchStats();
    refetchDag();
  };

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
      showFeedback('error', 'Failed to update process status.', false);
    } else {
      showFeedback(
        'success',
        isActive ? 'Process paused.' : 'Process resumed.'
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
        errData?.status || errData?.detail || 'Failed to trigger run.',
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
        errData?.status || errData?.detail || 'Failed to cancel the run.',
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

  if (!isSearching && isLoading) {
    return (
      <div className="flex items-center justify-center h-40">
        <PageLoader />
      </div>
    );
  }

  if (!isSearching && isError) {
    const status = (error as any)?.status;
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

  const visiblePages = getVisiblePages(page, totalPages);
  const latestCfg = latestRun ? getStatusConfig(latestRun.state) : null;

  return (
    <div className="flex flex-col gap-5">
      {/* ── Control card ───────────────────────────────────────────────────── */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        {/* Row 1: status + feedback + actions */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-gray-100">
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

          <div className="flex items-center gap-2">
            {feedback && (
              <span
                className={`text-xs ${feedback.type === 'error' ? 'text-red-500' : 'text-emerald-600'}`}
              >
                {feedback.message}
              </span>
            )}
            <button
              onClick={handleRunNow}
              disabled={isRunningNow || isTogglingStatus}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-primary text-white rounded-lg hover:bg-primary-600 transition-colors disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
            >
              {isRunningNow ? (
                <>
                  <TfiReload size={11} className="animate-spin" />
                  {t('dataProductExecution.running') || 'Running...'}
                </>
              ) : (
                <>
                  <FaPlay size={9} />
                  {t('dataProductExecution.run') || 'Run Now'}
                </>
              )}
            </button>
            <button
              onClick={handleToggleStatus}
              disabled={isTogglingStatus || isRunningNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium border border-gray-200 text-gray-600 bg-white rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isTogglingStatus ? (
                <TfiReload size={11} className="animate-spin" />
              ) : isActive ? (
                <FaPause size={9} />
              ) : (
                <FaPlay size={9} />
              )}
              {isActive
                ? t('dataProductExecution.pause') || 'Pause'
                : t('dataProductExecution.resume') || 'Resume'}
            </button>
          </div>
        </div>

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
                <span
                  className={`inline-flex items-center gap-1 text-[12px] font-medium px-2 py-0.5 rounded-full ring-1 ring-inset ${latestCfg?.badge}`}
                >
                  {latestRun.state}
                </span>
                <span className="text-[13px] text-gray-500">
                  {formatRelativeTime(latestRun.start_date)}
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
                {totalRuns === 1 ? 'run' : 'runs'}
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

          <div className="flex items-center rounded-lg border border-gray-200 overflow-hidden">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                onClick={() => handleFilterChange(f.key)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors border-r last:border-r-0 border-gray-200 ${
                  stateFilter === f.key
                    ? 'bg-primary text-white'
                    : 'bg-white text-gray-600 hover:bg-primary/5 hover:text-primary'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            onClick={refetchAll}
            className="text-gray-400 hover:text-primary transition-colors p-1"
            title="Refresh"
          >
            <TfiReload size={15} className={loading ? 'animate-spin' : ''} />
          </button>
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
              ? `No runs match "${searchTerm}"`
              : stateFilter !== 'all'
                ? `No ${stateFilter} runs`
                : t('dataProductExecution.noExecutionsTitle') ||
                  'No executions yet'
          }
          description={
            isSearching
              ? 'Try a different keyword or clear the search to see all runs.'
              : stateFilter !== 'all'
                ? `There are no runs with status "${stateFilter}". Try a different filter.`
                : t('dataProductExecution.noExecutionsDesc') ||
                  'Click Run Now above to trigger the first execution of this data product.'
          }
        >
          {isSearching || stateFilter !== 'all' ? (
            <button
              onClick={
                isSearching
                  ? handleClearSearch
                  : () => handleFilterChange('all')
              }
              className="flex items-center gap-2 h-10 px-5 bg-primary hover:bg-primary-600 text-white text-[13px] font-medium rounded-xl transition-colors"
            >
              {isSearching ? 'Clear search' : 'Show all runs'}
            </button>
          ) : (
            <button
              onClick={handleRunNow}
              disabled={isRunningNow}
              className="flex items-center gap-2 h-10 px-5 bg-primary hover:bg-primary-600 text-white text-[13px] font-medium rounded-xl transition-colors disabled:opacity-60"
            >
              <FaPlay size={10} />
              {t('dataProductExecution.run') || 'Run Now'}
            </button>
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
            />
          ))}
        </div>
      )}

      {/* ── Pagination ───────────────────────────────────────────────────────── */}
      {totalEntries > 0 && (
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-gray-500">
            {`Showing ${globalOffset + 1}–${Math.min(globalOffset + PAGE_SIZE, totalEntries)} of ${totalEntries}${isSearching ? ' matching' : ''} runs`}
          </span>

          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              {visiblePages[0] > 1 && (
                <>
                  <button
                    onClick={() => setPage(1)}
                    className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 text-xs text-gray-600 hover:bg-primary/5 hover:text-primary hover:border-primary/30 transition-colors"
                  >
                    1
                  </button>
                  {visiblePages[0] > 2 && (
                    <span className="w-7 text-center text-gray-400 text-xs">
                      …
                    </span>
                  )}
                </>
              )}
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-primary/5 hover:text-primary hover:border-primary/30 disabled:opacity-40 disabled:cursor-not-allowed text-xs transition-colors"
              >
                ‹
              </button>
              {visiblePages.map((p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-7 h-7 flex items-center justify-center rounded border text-xs font-medium transition-colors ${p === page ? 'bg-primary text-white border-primary' : 'border-gray-200 text-gray-600 hover:bg-primary/5 hover:text-primary hover:border-primary/30'}`}
                >
                  {p}
                </button>
              ))}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-primary/5 hover:text-primary hover:border-primary/30 disabled:opacity-40 disabled:cursor-not-allowed text-xs transition-colors"
              >
                ›
              </button>
              {visiblePages[visiblePages.length - 1] < totalPages && (
                <>
                  {visiblePages[visiblePages.length - 1] < totalPages - 1 && (
                    <span className="w-7 text-center text-gray-400 text-xs">
                      …
                    </span>
                  )}
                  <button
                    onClick={() => setPage(totalPages)}
                    className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 text-xs text-gray-600 hover:bg-primary/5 hover:text-primary hover:border-primary/30 transition-colors"
                  >
                    {totalPages}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ExecutionHistory;
