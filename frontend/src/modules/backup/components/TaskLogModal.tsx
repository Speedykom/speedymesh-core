import React, { useCallback, useState, Fragment } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { useGetTaskLogQuery } from '@/modules/backup/backup';
import { useTranslation } from 'react-i18next';
import { X, Copy, CheckCheck, Terminal } from 'lucide-react';
import { PageLoader } from '@/common/components/ui/PageLoader';

interface TaskLogModalProps {
  dag_id: string;
  dag_run_id: string;
  task_id: string;
  isOpen: boolean;
  onClose: () => void;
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

export default function TaskLogModal({
  dag_id,
  dag_run_id,
  task_id,
  isOpen,
  onClose,
}: TaskLogModalProps) {
  const { t } = useTranslation();
  const { data, error, isLoading } = useGetTaskLogQuery({
    dag_id,
    dag_run_id,
    task_id,
  });
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (data?.log) {
      navigator.clipboard.writeText(data.log);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [data?.log]);

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[10000]" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            aria-hidden="true"
          />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-5xl rounded-xl bg-white shadow-2xl overflow-hidden border border-gray-100 transition-all">
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-primary/10 rounded-lg">
                      <Terminal className="h-4 w-4 text-primary" />
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">
                        {t('backupRestoreExecution.logDetails')}
                      </p>
                      <Dialog.Title className="text-sm font-semibold text-gray-900 mt-0.5">
                        {task_id}
                      </Dialog.Title>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {data?.log && (
                      <button
                        onClick={handleCopy}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 rounded-lg transition-all duration-200"
                      >
                        {copied ? (
                          <CheckCheck className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copied ? 'Copied!' : 'Copy'}
                      </button>
                    )}
                    <button
                      onClick={onClose}
                      className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-all duration-200"
                      aria-label="Close"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="px-5 pt-4 pb-2 bg-gray-50">
                  {isLoading && (
                    <div className="flex items-center justify-center h-40">
                      <PageLoader />
                    </div>
                  )}
                  {error && (
                    <div className="flex items-center justify-center h-40 text-sm text-red-500">
                      {t('backupRestoreExecution.error')}
                    </div>
                  )}
                  {data?.log && (
                    <div className="rounded-lg bg-white border border-gray-200 overflow-auto max-h-[62vh] min-h-[200px] p-4">
                      <HighlightedLog log={data.log} />
                    </div>
                  )}
                </div>

                {/* Line count */}
                {data?.log && (
                  <div className="px-6 py-1.5 bg-gray-50">
                    <span className="text-[10px] text-gray-400 font-mono">
                      {data.log.split('\n').length} lines
                    </span>
                  </div>
                )}

                <div className="flex justify-end px-6 py-4 border-t border-gray-100 bg-white">
                  <button
                    onClick={onClose}
                    className="px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-lg transition-all duration-200"
                  >
                    {t('buttons.close')}
                  </button>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
