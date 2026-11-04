import { useTranslation } from 'react-i18next';
import { useGetTaskLogQuery } from '@/modules/process/process';
import TaskLogModal from '@/common/components/TaskLogModal';

interface TaskLogModalProps {
  dag_id: string;
  dag_run_id: string;
  task_id: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function TaskLogModalWithData({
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
    <TaskLogModal
      taskId={task_id}
      heading={t('dataProductExecution.logDetails')}
      isOpen={isOpen}
      onClose={onClose}
      log={data?.log}
      isLoading={isLoading}
      error={error}
      errorMessage={t('dataProductExecution.logError')}
    />
  );
}
