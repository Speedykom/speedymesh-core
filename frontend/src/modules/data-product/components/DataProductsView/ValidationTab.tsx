import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  HelpCircle,
  Loader2,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { EmptyState } from '@/common/components/ui/EmptyState';
import {
  useGetLatestValidationResultQuery,
  useGetValidationHistoryQuery,
} from '@/modules/data-product/data-product';
import type {
  ValidationCheck,
  ValidationResult,
  ValidationStatus,
} from '@/modules/data-product/interface';
import {
  complianceLine,
  groupValidationChecksByDimension,
  QUALITY_DIMENSIONS,
  type QualityCheckGroup,
} from '@/modules/data-product/utils/quality';
import ComplianceTrend from './ComplianceTrend';
import { ComplianceText } from '../quality/ComplianceText';
import CopyLogsButton from './CopyLogsButton';
import {
  RunValidationButton,
  RunValidationNotice,
  RunValidationProgress,
  useValidationRun,
} from './RunValidation';
import Button from '@/common/components/ui/Button';

interface QualityTabProps {
  dataProductId: string;
}

type DisplayStatus = ValidationStatus | 'pending';

const STATUS_CONFIG: Record<
  DisplayStatus,
  {
    icon: React.ReactNode;
    iconBg: string;
    badge: string;
    dot: string;
  }
> = {
  passed: {
    icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
    iconBg: 'bg-emerald-50',
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/30',
    dot: 'bg-emerald-500',
  },
  failed: {
    icon: <XCircle className="w-4 h-4 text-red-600" />,
    iconBg: 'bg-red-50',
    badge: 'bg-red-50 text-red-700 ring-red-600/30',
    dot: 'bg-red-500',
  },
  error: {
    icon: <AlertCircle className="w-4 h-4 text-amber-600" />,
    iconBg: 'bg-amber-50',
    badge: 'bg-amber-50 text-amber-700 ring-amber-500/30',
    dot: 'bg-amber-500',
  },
  warning: {
    icon: <AlertCircle className="w-4 h-4 text-amber-600" />,
    iconBg: 'bg-amber-50',
    badge: 'bg-amber-50 text-amber-700 ring-amber-500/30',
    dot: 'bg-amber-500',
  },
  pending: {
    icon: <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />,
    iconBg: 'bg-blue-50',
    badge: 'bg-blue-50 text-blue-700 ring-blue-600/30',
    dot: 'bg-blue-400',
  },
  skipped: {
    icon: <HelpCircle className="w-4 h-4 text-gray-400" />,
    iconBg: 'bg-gray-50',
    badge: 'bg-gray-50 text-gray-600 ring-gray-400/30',
    dot: 'bg-gray-400',
  },
  not_run: {
    icon: <HelpCircle className="w-4 h-4 text-gray-400" />,
    iconBg: 'bg-gray-50',
    badge: 'bg-gray-50 text-gray-600 ring-gray-400/30',
    dot: 'bg-gray-300',
  },
  unknown: {
    icon: <HelpCircle className="w-4 h-4 text-gray-400" />,
    iconBg: 'bg-gray-50',
    badge: 'bg-gray-50 text-gray-600 ring-gray-400/30',
    dot: 'bg-gray-400',
  },
};

function normaliseResult(raw?: string): DisplayStatus {
  if (!raw) return 'unknown';
  const lower = raw.toLowerCase();
  if (lower === 'pass') return 'passed';
  if (lower === 'fail') return 'failed';
  if (lower === 'running') return 'pending';
  if (lower in STATUS_CONFIG) return lower as DisplayStatus;
  return 'unknown';
}

function ResultBadge({ result }: { result: string }) {
  const { t } = useTranslation();
  const status = normaliseResult(result);
  const config = STATUS_CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ring-1 ring-inset ${config.badge}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {t(`dataProductDetails.quality.status.${status}`)}
    </span>
  );
}

function DimensionSummary({ result }: { result: ValidationResult }) {
  const { t } = useTranslation();

  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3"
      data-testid="quality-summary"
    >
      {QUALITY_DIMENSIONS.map((dimension) => {
        const entry = result.summary[dimension];
        const config = STATUS_CONFIG[entry.status];
        return (
          <div
            key={dimension}
            className="rounded-lg border border-hairline p-4 bg-white"
            data-testid={`quality-summary-${dimension}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-ink">
                  {t(`dataProductDetails.quality.dimensions.${dimension}`)}
                </p>
                <p className="text-xs text-muted mt-1">
                  {t('dataProductDetails.quality.summaryTotal', {
                    count: entry.counts.total,
                  })}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full ring-1 ring-inset ${config.badge}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
                {t(`dataProductDetails.quality.status.${entry.status}`)}
              </span>
            </div>
            <p className="text-xs text-muted mt-3">
              {t('dataProductDetails.quality.summaryCounts', {
                passed: entry.counts.passed,
                failed: entry.counts.failed,
                warning: entry.counts.warning,
                error: entry.counts.error,
                skipped: entry.counts.skipped,
                unknown: entry.counts.unknown,
              })}
            </p>
          </div>
        );
      })}
    </div>
  );
}

const displayValue = (value: unknown) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
};

const thresholdForCheck = (check: ValidationCheck) => {
  const diagnostics = check.details?.diagnostics;
  if (!diagnostics || typeof diagnostics !== 'object') return '—';
  const values = diagnostics as Record<string, unknown>;
  for (const key of [
    'threshold',
    'expected',
    'constraint',
    'constraints',
    'minimum',
    'maximum',
  ]) {
    if (values[key] !== undefined && values[key] !== null) {
      return displayValue(values[key]);
    }
  }
  return '—';
};

function DimensionRules({ result }: { result: ValidationResult }) {
  const { t } = useTranslation();
  const groups = groupValidationChecksByDimension(result.checks ?? []);
  const orderedGroups: QualityCheckGroup[] = [
    ...QUALITY_DIMENSIONS,
    'uncategorized',
  ];
  const visibleGroups = orderedGroups.filter(
    (dimension) => groups[dimension].length > 0
  );

  if (!visibleGroups.length) {
    return (
      <p className="text-sm text-muted pt-4 border-t border-hairline">
        {t('dataProductDetails.noValidationResult')}
      </p>
    );
  }

  return (
    <div className="space-y-4" data-testid="quality-rules">
      {visibleGroups.map((dimension) => (
        <section
          key={dimension}
          className="border border-hairline rounded-lg overflow-hidden"
          data-testid={`quality-rules-${dimension}`}
        >
          <div className="px-4 py-3 bg-gray-50 border-b border-hairline flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink">
              {t(`dataProductDetails.quality.dimensions.${dimension}`)}
            </h3>
            <span className="text-xs text-muted">
              {groups[dimension].length}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                    {t('dataProductDetails.quality.rule')}
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                    {t('dataProductDetails.quality.field')}
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                    {t('dataProductDetails.quality.threshold')}
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                    {t('dataProductDetails.historyResult')}
                  </th>
                  <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                    {t('dataProductDetails.reason')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {groups[dimension].map((check, index) => (
                  <tr
                    key={check.ruleId ?? `${check.name}-${index}`}
                    className="hover:bg-gray-50 transition-colors"
                    data-testid="quality-rule"
                  >
                    <td className="px-4 py-3 text-sm font-medium text-ink">
                      {check.name || check.type}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted">
                      {check.field || check.details?.field || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted font-mono">
                      {thresholdForCheck(check)}
                    </td>
                    <td className="px-4 py-3">
                      <ResultBadge result={check.result} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted max-w-sm">
                      {check.reason || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

function LogsToggleButton({
  open,
  onClick,
}: {
  open: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant={open ? 'primary' : 'neutral'}
      size="xs"
      icon={Terminal}
      onClick={onClick}
      data-testid="quality-logs-toggle"
    >
      {t('dataProductDetails.viewLogs')}
    </Button>
  );
}

function ValidationLogsPanel({ logs }: { logs: unknown }) {
  const { t } = useTranslation();
  const text = logs ? JSON.stringify(logs, null, 2) : '';
  return (
    <div
      className="bg-gray-900 rounded-md mx-4 my-2 overflow-hidden"
      data-testid="quality-logs"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700">
        <span className="text-xs font-mono text-gray-400">
          {t('dataProductDetails.logsModalTitle')}
        </span>
        {text && <CopyLogsButton logs={text} />}
      </div>
      <pre className="px-3 py-3 text-xs text-gray-200 font-mono whitespace-pre-wrap max-h-72 overflow-y-auto leading-relaxed">
        {text || (
          <span className="text-gray-500 italic">
            {t('dataProductDetails.noLogsAvailable')}
          </span>
        )}
      </pre>
    </div>
  );
}

function HistoryRow({ entry }: { entry: ValidationResult }) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();
  const [open, setOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const hasFullDetails = entry.detailLevel === 'full';

  return (
    <>
      <tr
        className="cursor-pointer hover:bg-gray-50 transition-colors"
        onClick={() => hasFullDetails && setOpen((value) => !value)}
      >
        <td className="px-4 py-3 text-muted">
          {hasFullDetails &&
            (open ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}
        </td>
        <td className="px-4 py-3 text-xs text-muted font-mono">
          {entry.id?.slice(0, 8)}…
        </td>
        <td className="px-4 py-3 text-xs text-muted">
          {entry.data_contract_version || '—'}
        </td>
        <td className="px-4 py-3 text-xs text-muted">
          {formatDateTime(entry.timestamp_end || entry.timestamp_start)}
        </td>
        <td className="px-4 py-3">
          <ResultBadge result={entry.result} />
        </td>
        <td className="px-4 py-3 text-xs text-muted">
          {hasFullDetails ? t('dataProductDetails.viewChecks') : '—'}
        </td>
        <td className="px-4 py-3" onClick={(event) => event.stopPropagation()}>
          {hasFullDetails && (
            <LogsToggleButton
              open={logsOpen}
              onClick={() => setLogsOpen((value) => !value)}
            />
          )}
        </td>
      </tr>
      {open && hasFullDetails && (
        <tr>
          <td colSpan={7} className="px-6 py-4 bg-gray-50">
            <DimensionRules result={entry} />
          </td>
        </tr>
      )}
      {logsOpen && hasFullDetails && (
        <tr>
          <td colSpan={7} className="bg-gray-50">
            <ValidationLogsPanel logs={entry.details?.logs} />
          </td>
        </tr>
      )}
    </>
  );
}

export default function QualityTab({ dataProductId }: QualityTabProps) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showLatestLogs, setShowLatestLogs] = useState(false);

  const {
    data: latest,
    isLoading: latestLoading,
    isError: latestError,
  } = useGetLatestValidationResultQuery({ dataProductId });
  const hasFullDetails = latest?.detailLevel === 'full';

  const {
    data: history,
    isLoading: historyLoading,
    isError: historyError,
  } = useGetValidationHistoryQuery(
    { dataProductId, limit: 20 },
    { skip: !historyOpen || !hasFullDetails }
  );
  const validationRun = useValidationRun(dataProductId, latest);

  if (latestLoading) {
    return (
      <div className="flex items-center justify-center h-40 gap-2 text-muted">
        <Loader2 size={20} className="animate-spin" />
        <span className="text-sm">
          {t('dataProductDetails.historyLoading')}
        </span>
      </div>
    );
  }

  if (latestError) {
    return (
      <div className="flex items-center justify-center h-40 gap-2 text-red-500 text-sm">
        <AlertCircle size={18} />
        {t('dataProductDetails.errorLoadingValidationResult')}
      </div>
    );
  }

  if (!latest) {
    return (
      <EmptyState
        icon={ClipboardList}
        title={t('dataProductDetails.noValidationResult')}
        description={t('dataProductDetails.noValidationResultNoData')}
      >
        {/* An owner or editor can start the product's first run from here. */}
        {validationRun.canRun && (
          <div className="flex flex-col items-center gap-2 w-64 max-w-full">
            <RunValidationButton
              running={validationRun.running}
              onRun={validationRun.run}
            />
            {validationRun.startedAt !== null && (
              <div className="w-full">
                <RunValidationProgress
                  startedAt={validationRun.startedAt}
                  step={validationRun.step}
                  usualSeconds={validationRun.usualSeconds}
                />
              </div>
            )}
            <RunValidationNotice notice={validationRun.notice} />
          </div>
        )}
      </EmptyState>
    );
  }

  const status = normaliseResult(latest.result);
  const config = STATUS_CONFIG[status];
  const compliance = complianceLine(latest);

  return (
    <section
      className="flex flex-col gap-4"
      data-testid="quality-tab"
      aria-busy={validationRun.startedAt !== null}
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-white border border-hairline rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-hairline">
          <div className="flex items-center gap-3">
            <div
              className={`w-8 h-8 ${config.iconBg} rounded-lg flex items-center justify-center shrink-0`}
            >
              {config.icon}
            </div>
            <div>
              <p className="text-xs font-semibold text-muted uppercase tracking-wide">
                {t('dataProductDetails.quality.title')}
              </p>
              {/* The score leads; the status stays in the badge on the right. */}
              <p
                className="text-sm font-semibold text-ink leading-snug"
                data-testid="quality-score"
              >
                {compliance ? (
                  <ComplianceText line={compliance} />
                ) : (
                  t(`dataProductDetails.quality.status.${status}`)
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <ResultBadge result={latest.result} />
            <span className="text-xs text-muted" data-testid="quality-time">
              {formatDateTime(latest.timestamp_end || latest.timestamp_start)}
            </span>
            {hasFullDetails && (
              <LogsToggleButton
                open={showLatestLogs}
                onClick={() => setShowLatestLogs((value) => !value)}
              />
            )}
            {validationRun.canRun && (
              <RunValidationButton
                running={validationRun.running}
                onRun={validationRun.run}
              />
            )}
          </div>
        </div>

        {(validationRun.notice || validationRun.startedAt !== null) && (
          <div className="px-5 py-2.5 border-b border-hairline bg-gray-50 flex flex-col gap-2">
            {validationRun.startedAt !== null && (
              <RunValidationProgress
                startedAt={validationRun.startedAt}
                step={validationRun.step}
                usualSeconds={validationRun.usualSeconds}
              />
            )}
            <RunValidationNotice notice={validationRun.notice} />
          </div>
        )}

        <div className="px-5 py-5 flex flex-col gap-5">
          {latest.data_contract_version && (
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-muted uppercase tracking-wide">
                {t('dataProductDetails.historyDataContractVersion')}
              </p>
              <span
                className="font-mono text-xs font-medium text-ink bg-gray-50 border border-hairline px-2 py-0.5 rounded"
                data-testid="quality-contract-version"
              >
                {latest.data_contract_version}
              </span>
            </div>
          )}
          <DimensionSummary result={latest} />
          {/* How it is now, then how it has been, then what exactly failed:
              the per-rule tables can be long, so the trend comes before them. */}
          <ComplianceTrend dataProductId={dataProductId} />
          {hasFullDetails && <DimensionRules result={latest} />}
        </div>

        {showLatestLogs && hasFullDetails && (
          <ValidationLogsPanel logs={latest.details?.logs} />
        )}
      </motion.div>

      {hasFullDetails && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
          className="bg-white border border-hairline rounded-lg overflow-hidden"
          data-testid="quality-history"
        >
          <Button
            variant="ghost"
            onClick={() => setHistoryOpen((value) => !value)}
            className="w-full justify-between px-5 py-4 rounded-none whitespace-normal"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-primary-50 rounded-lg flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-primary" />
              </div>
              <span className="text-sm font-semibold text-ink">
                {t('dataProductDetails.quality.history')}
              </span>
            </div>
            <motion.div
              animate={{ rotate: historyOpen ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <ChevronDown className="h-4 w-4 text-muted" />
            </motion.div>
          </Button>

          <AnimatePresence initial={false}>
            {historyOpen && (
              <motion.div
                key="history-body"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="border-t border-hairline overflow-x-auto">
                  {historyLoading ? (
                    <div className="flex items-center justify-center h-20 gap-2 text-muted text-sm">
                      <Loader2 size={16} className="animate-spin" />
                      {t('dataProductDetails.historyLoading')}
                    </div>
                  ) : historyError ? (
                    <div className="flex items-center justify-center h-20 gap-2 text-red-500 text-sm">
                      <AlertCircle size={16} />
                      {t('dataProductDetails.errorLoadingHistory')}
                    </div>
                  ) : !history || history.length === 0 ? (
                    <div className="flex items-center justify-center h-20 text-muted text-sm">
                      {t('dataProductDetails.noValidationHistory')}
                    </div>
                  ) : (
                    <table className="w-full min-w-[780px] text-sm">
                      <thead className="bg-gray-50 border-b border-hairline">
                        <tr>
                          <th className="w-8" />
                          <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                            {t('dataProductDetails.historyId')}
                          </th>
                          <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                            {t('dataProductDetails.historyDataContractVersion')}
                          </th>
                          <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                            {t('dataProductDetails.historyTimestamp')}
                          </th>
                          <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                            {t('dataProductDetails.historyResult')}
                          </th>
                          <th className="px-4 py-2.5 text-left text-xs font-semibold text-muted uppercase tracking-wide">
                            {t('dataProductDetails.historyChecks')}
                          </th>
                          <th className="w-8" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {history.map((entry: ValidationResult) => (
                          <HistoryRow key={entry.id} entry={entry} />
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </section>
  );
}
