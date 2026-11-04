import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, CheckCheck, Terminal } from 'lucide-react';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';
import Modal from '@/common/components/ui/Modal';

interface TaskLogModalProps {
  /** The task whose log is shown. It is the title of the popup. */
  taskId: string;
  /** The small line under the title that says what the log is, e.g. "Log details for". */
  heading: string;
  isOpen: boolean;
  onClose: () => void;
  /** The log text, once it has loaded. */
  log?: string;
  isLoading?: boolean;
  error?: unknown;
  /** Shown when the log could not be loaded. */
  errorMessage: string;
}

const LEVEL_CLASS: Record<string, string> = {
  INFO: 'text-emerald-600',
  WARNING: 'text-amber-600',
  WARN: 'text-amber-600',
  ERROR: 'text-red-600',
  CRITICAL: 'text-red-600',
  FATAL: 'text-red-700',
  DEBUG: 'text-sky-600',
};

const AIRFLOW_RE =
  /^(\[[\d\-T:.+Z]+\])\s*(\{[^}]+\})\s*(INFO|WARNING|WARN|ERROR|CRITICAL|FATAL|DEBUG)\s*-\s*([\s\S]*)/;

function parseLine(line: string): React.ReactNode {
  const m = line.match(AIRFLOW_RE);
  if (m) {
    const [, ts, file, level, msg] = m;
    return (
      <>
        <span className="text-gray-400 select-none">{ts} </span>
        <span className="text-violet-600">{file} </span>
        <span
          className={`font-semibold ${LEVEL_CLASS[level] ?? 'text-gray-600'}`}
        >
          {level}
        </span>
        <span className="text-gray-400"> – </span>
        <span className="text-gray-800">{msg}</span>
      </>
    );
  }
  if (/^\*/.test(line))
    return <span className="text-primary font-medium">{line}</span>;
  if (/^[0-9a-f]{8,}$/i.test(line.trim()))
    return <span className="text-gray-400">{line}</span>;
  return <span className="text-gray-600">{line}</span>;
}

function HighlightedLog({ log }: { log: string }) {
  const lines = log.split('\n');
  return (
    <div className="font-mono text-xs leading-[1.6]">
      {lines.map((line, i) => (
        <div
          key={i}
          className="flex hover:bg-gray-100 rounded-sm whitespace-pre-wrap break-all"
        >
          <span className="w-10 flex-shrink-0 text-right pr-3 text-gray-400 select-none tabular-nums py-px">
            {i + 1}
          </span>
          <div className="flex-1 min-w-0 py-px">{parseLine(line)}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * One popup for an Airflow task log, used by the process history and the
 * backup history. The caller loads the log; this only shows it, so the two
 * places cannot drift apart again.
 */
export default function TaskLogModal({
  taskId,
  heading,
  isOpen,
  onClose,
  log,
  isLoading,
  error,
  errorMessage,
}: TaskLogModalProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (log) {
      navigator.clipboard.writeText(log);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [log]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="wide"
      title={taskId}
      subtitle={heading}
      icon={
        <div className="p-2 bg-primary/10 rounded-lg">
          <Terminal className="h-4 w-4 text-primary" />
        </div>
      }
      headerExtra={
        log ? (
          <Button
            variant="ghost"
            size="sm"
            icon={copied ? CheckCheck : Copy}
            onClick={handleCopy}
          >
            {copied ? t('common.copied') : t('common.copy')}
          </Button>
        ) : undefined
      }
    >
      {isLoading && (
        <div className="flex items-center justify-center h-40">
          <PageLoader />
        </div>
      )}
      {!!error && (
        <div className="flex items-center justify-center h-40 text-sm text-red-500">
          {errorMessage}
        </div>
      )}
      {log && (
        <>
          <div className="rounded-lg bg-white border border-gray-200 overflow-auto max-h-[62vh] min-h-[200px] p-4">
            <HighlightedLog log={log} />
          </div>
          <p className="mt-2 text-[10px] text-gray-400 font-mono">
            {t('common.linesCount', { count: log.split('\n').length })}
          </p>
        </>
      )}
    </Modal>
  );
}
