import React from 'react';
import { Modal, Button } from '@tremor/react';
import { useGetTaskLogQuery } from '@/modules/process/process';
import { useTranslation } from 'react-i18next';

interface TaskLogModalProps {
  dag_id: string;
  dag_run_id: string;
  task_id: string;
  isOpen: boolean;
  onClose: () => void;
}

const TaskLogModal: React.FC<TaskLogModalProps> = ({
  dag_id,
  dag_run_id,
  task_id,
  isOpen,
  onClose,
}) => {
  const { t } = useTranslation();
  const { data, error, isLoading } = useGetTaskLogQuery({
    dag_id,
    dag_run_id,
    task_id,
  });

  return (
    <Modal isOpen={isOpen} onClose={onClose}>
      <div className="p-4">
        <h3 className="text-lg font-bold">{t('dataProductExecution.log')}</h3>
        {isLoading && <div>{t('loading')}</div>}
        {error && <div>{t('error')}</div>}
        {data && <pre className="mt-4 p-2 bg-gray-100 rounded">{data.log}</pre>}
        <Button onClick={onClose} className="mt-4">
          {t('close')}
        </Button>
      </div>
    </Modal>
  );
};

export default TaskLogModal;
