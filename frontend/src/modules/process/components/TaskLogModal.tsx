import SharedTaskLogModal from '@/common/components/TaskLogModal';
import { useGetTaskLogQuery } from '@/modules/process/process';

interface TaskLogModalProps {
  dag_id: string;
  dag_run_id: string;
  task_id: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function TaskLogModal(props: TaskLogModalProps) {
  return (
    <SharedTaskLogModal
      {...props}
      useTaskLogQuery={useGetTaskLogQuery}
      titleKey="dataProductExecution.logDetails"
      errorKey="dataProductExecution.logError"
    />
  );
}
