import React from 'react';
import { Dialog } from '@headlessui/react';
import { useGetTaskLogQuery } from '@/modules/backup/backup';
import { useTranslation } from 'react-i18next';

interface TaskLogModalProps {
  dag_id: string;
  dag_run_id: string;
  task_id: string;
  isOpen: boolean;
  onClose: () => void;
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

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="mx-auto max-w-6xl w-full rounded bg-white p-4">
          <h3 className="text-lg font-bold">
            {t('backupRestoreExecution.logDetails')} {task_id}
          </h3>
          {isLoading && <div>{t('common.loading')}</div>}
          {error && <div>{t('backupRestoreExecution.error')}</div>}
          {data && (
            <pre className="mt-4 p-2 bg-gray-100 rounded overflow-auto max-h-[70vh]">
              {data.log}
            </pre>
          )}
          <button
            onClick={onClose}
            className="mt-4 px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            {t('buttons.close')}
          </button>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
}
