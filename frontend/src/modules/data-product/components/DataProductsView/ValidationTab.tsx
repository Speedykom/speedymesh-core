import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  Loader2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { motion, AnimatePresence } from 'framer-motion';
import {
  useGetLatestValidationResultQuery,
  useGetValidationHistoryQuery,
} from '@/modules/data-product/data-product';
import type { ValidationResult } from '@/modules/data-product/interface';
import CopyLogsButton from './CopyLogsButton';

interface ValidationTabProps {
  dataProductId: string;
}

const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

type ResultKey = 'passed' | 'failed' | 'error' | 'pending' | 'unknown';

const RESULT_CONFIG: Record<
  ResultKey,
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
  pending: {
    icon: <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />,
    iconBg: 'bg-blue-50',
    badge: 'bg-blue-50 text-blue-700 ring-blue-600/30',
    dot: 'bg-blue-400',
  },
  unknown: {
    icon: <HelpCircle className="w-4 h-4 text-gray-400" />,
    iconBg: 'bg-gray-50',
    badge: 'bg-gray-50 text-gray-600 ring-gray-400/30',
    dot: 'bg-gray-400',
  },
};

function normaliseResult(raw?: string): ResultKey {
  if (!raw) return 'unknown';
  const lower = raw.toLowerCase();
  if (lower === 'passed' || lower === 'pass') return 'passed';
  if (lower === 'failed' || lower === 'fail') return 'failed';
  if (lower === 'error') return 'error';
  if (lower === 'pending' || lower === 'running') return 'pending';
  return 'unknown';
}

function ChecksTable({ result }: { result: ValidationResult }) {
  const { t } = useTranslation();
  const checks = result.checks ?? [];

  if (checks.length === 0) {
    return (
      <p className="text-sm text-[#717171] pt-4 border-t border-[#ebe6e8]">
        {t('dataProductDetails.noValidationResult')}
      </p>
    );
  }

  return (
    <div className="border-t border-[#ebe6e8] mt-4 overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-[#f9fafb]">
          <tr>
            <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
              {t('dataProductDetails.historyResult')}
            </th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
              {t('dataProductDetails.historyChecks')}
            </th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
              {t('dataProductDetails.reason')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#ebe6e8]">
          {checks.map((check, i) => {
            const cfg = RESULT_CONFIG[normaliseResult(check.result)];
            return (
              <tr key={i} className="hover:bg-[#f9fafb] transition-colors">
                <td className="px-4 py-2.5">
                  <span
                    className={`inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-full ring-1 ring-inset ${cfg.badge}`}
                  >
                    {check.result}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-sm font-medium text-[#0b0b0b]">
                  {check.name || check.type}
                </td>
                <td className="px-4 py-2.5 text-xs text-[#717171] max-w-xs truncate">
                  {check.reason || '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors ${
        open
          ? 'bg-gray-800 text-white border-gray-800'
          : 'border-[#ebe6e8] text-[#717171] bg-white hover:bg-[#f9fafb]'
      }`}
    >
      <Terminal size={12} />
      {t('dataProductDetails.viewLogs')}
    </button>
  );
}

function ValidationLogsPanel({ logs }: { logs: unknown }) {
  const { t } = useTranslation();
  const text = logs ? JSON.stringify(logs, null, 2) : '';
  return (
    <div className="bg-gray-900 rounded-md mx-4 my-2 overflow-hidden">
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
  const [open, setOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const key = normaliseResult(entry.result);
  const cfg = RESULT_CONFIG[key];

  return (
    <>
      <tr
        className="cursor-pointer hover:bg-[#f9fafb] transition-colors"
        onClick={() => setOpen((v) => !v)}
      >
        <td className="px-4 py-3 text-[#717171]">
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </td>
        <td className="px-4 py-3 text-xs text-[#717171] font-mono">
          {entry.id?.slice(0, 8)}…
        </td>
        <td className="px-4 py-3 text-xs text-[#717171]">
          {entry.data_contract_version || '—'}
        </td>
        <td className="px-4 py-3 text-xs text-[#717171]">
          {formatDateTime(entry.timestamp_end || entry.timestamp_start)}
        </td>
        <td className="px-4 py-3">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full ring-1 ring-inset ${cfg.badge}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
            {entry.result}
          </span>
        </td>
        <td className="px-4 py-3 text-xs text-[#717171]">
          {t('dataProductDetails.viewChecks')}
        </td>
        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
          <LogsToggleButton
            open={logsOpen}
            onClick={() => setLogsOpen((v) => !v)}
          />
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="px-6 py-4 bg-[#f9fafb]">
            <ChecksTable result={entry} />
          </td>
        </tr>
      )}
      {logsOpen && (
        <tr>
          <td colSpan={7} className="bg-[#f9fafb]">
            <ValidationLogsPanel logs={entry.details?.logs} />
          </td>
        </tr>
      )}
    </>
  );
}

export default function ValidationTab({ dataProductId }: ValidationTabProps) {
  const { t } = useTranslation();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showLatestLogs, setShowLatestLogs] = useState(false);

  const {
    data: latest,
    isLoading: latestLoading,
    isError: latestError,
  } = useGetLatestValidationResultQuery({ dataProductId });

  const {
    data: history,
    isLoading: historyLoading,
    isError: historyError,
  } = useGetValidationHistoryQuery(
    { dataProductId, limit: 20 },
    { skip: !historyOpen }
  );

  if (latestLoading) {
    return (
      <div className="flex items-center justify-center h-40 gap-2 text-[#717171]">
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
      />
    );
  }

  const key = normaliseResult(latest.result);
  const cfg = RESULT_CONFIG[key];

  const resultTitle: Record<ResultKey, string> = {
    passed: t('dataProductDetails.validationPassedTitle'),
    failed: t('dataProductDetails.validationFailedTitle'),
    error: t('dataProductDetails.validationErrorTitle'),
    pending: t('dataProductDetails.validationProgress'),
    unknown: t('dataProductDetails.validationUnknown'),
  };
  const resultMessage: Record<ResultKey, string> = {
    passed: t('dataProductDetails.validationPassedMessage'),
    failed: t('dataProductDetails.validationFailedMessage'),
    error: t('dataProductDetails.validationErrorMessage'),
    pending: t('dataProductDetails.validationProgress'),
    unknown: t('dataProductDetails.validationUnknown'),
  };

  return (
    <section className="flex flex-col gap-4">
      {/* Latest result card */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 flex items-center justify-between border-b border-[#ebe6e8]">
          <div className="flex items-center gap-3">
            <div
              className={`w-8 h-8 ${cfg.iconBg} rounded-lg flex items-center justify-center shrink-0`}
            >
              {cfg.icon}
            </div>
            <div>
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.fourthCardDataContractLabel')}
              </p>
              <p className="text-sm font-semibold text-[#0b0b0b] leading-snug">
                {resultTitle[key]}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ring-1 ring-inset ${cfg.badge}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
              {latest.result}
            </span>
            <span className="text-xs text-[#717171]">
              {formatDateTime(latest.timestamp_end || latest.timestamp_start)}
            </span>
            <LogsToggleButton
              open={showLatestLogs}
              onClick={() => setShowLatestLogs((v) => !v)}
            />
          </div>
        </div>

        <div className="px-5 py-5 flex flex-col gap-4">
          <p className="text-sm text-[#717171] leading-relaxed">
            {resultMessage[key]}
          </p>

          {latest.data_contract_version && (
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-[#717171] uppercase tracking-wide">
                {t('dataProductDetails.historyDataContractVersion')}
              </p>
              <span className="font-mono text-xs font-medium text-[#0b0b0b] bg-[#f9fafb] border border-[#ebe6e8] px-2 py-0.5 rounded">
                {latest.data_contract_version}
              </span>
            </div>
          )}

          <ChecksTable result={latest} />
        </div>

        {showLatestLogs && <ValidationLogsPanel logs={latest.details?.logs} />}
      </motion.div>

      {/* Validation history accordion */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.05 }}
        className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden"
      >
        <button
          onClick={() => setHistoryOpen((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-4 hover:bg-[#f9fafb] transition-colors duration-150"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary-50 rounded-lg flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-primary" />
            </div>
            <span className="text-sm font-semibold text-[#0b0b0b]">
              {t('dataProductDetails.showHistory')}
            </span>
          </div>
          <motion.div
            animate={{ rotate: historyOpen ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <ChevronDown className="h-4 w-4 text-[#717171]" />
          </motion.div>
        </button>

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
              <div className="border-t border-[#ebe6e8]">
                {historyLoading ? (
                  <div className="flex items-center justify-center h-20 gap-2 text-[#717171] text-sm">
                    <Loader2 size={16} className="animate-spin" />
                    {t('dataProductDetails.historyLoading')}
                  </div>
                ) : historyError ? (
                  <div className="flex items-center justify-center h-20 gap-2 text-red-500 text-sm">
                    <AlertCircle size={16} />
                    {t('dataProductDetails.errorLoadingHistory')}
                  </div>
                ) : !history || history.length === 0 ? (
                  <div className="flex items-center justify-center h-20 text-[#717171] text-sm">
                    {t('dataProductDetails.noValidationHistory')}
                  </div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-[#f9fafb] border-b border-[#ebe6e8]">
                      <tr>
                        <th className="w-8" />
                        <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
                          {t('dataProductDetails.historyId')}
                        </th>
                        <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
                          {t('dataProductDetails.historyDataContractVersion')}
                        </th>
                        <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
                          {t('dataProductDetails.historyTimestamp')}
                        </th>
                        <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
                          {t('dataProductDetails.historyResult')}
                        </th>
                        <th className="px-4 py-2.5 text-left text-xs font-semibold text-[#717171] uppercase tracking-wide">
                          {t('dataProductDetails.historyChecks')}
                        </th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ebe6e8]">
                      {(history as ValidationResult[]).map((entry) => (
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
    </section>
  );
}
