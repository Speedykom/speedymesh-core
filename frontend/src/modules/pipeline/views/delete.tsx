import { useGetProcessByTaskIdQuery } from '@/modules/process/process';
import { toast } from 'react-toastify';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { DagDetails } from '@/modules/process/interface';
import { useDeletePipelineMutation } from '../pipeline';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

type DeletePipelineProps = {
  hideModal: () => void;
  taskId: any;
  onDeleteSuccess?: (deletedPipelineId: string) => void;
};

export const DeletePipeline = ({
  hideModal,
  taskId,
  onDeleteSuccess,
}: DeletePipelineProps) => {
  const { t } = useTranslation();
  const { data, isLoading, isSuccess } = useGetProcessByTaskIdQuery(taskId);
  const [deleteTask] = useDeletePipelineMutation();
  const [activatedProcesses, setActivatedProcesses] = useState<DagDetails[]>(
    []
  );

  useEffect(() => {
    if (isSuccess) {
      const activated =
        data?.dags.filter((process: { status: any }) => !process.status) || [];
      setActivatedProcesses(activated);
    }
  }, [isSuccess, data]);

  const handleOk = async () => {
    const dagIdList = activatedProcesses.map(
      (dag: { dag_id: any }) => dag.dag_id
    );
    try {
      await deleteTask({ name: taskId, dags: dagIdList }).unwrap();
      onDeleteSuccess?.(taskId);
    } catch {
      toast.error(`${t('pipeline.delete.deletionErrorMessage')}`, {
        position: 'top-right',
      });
    }
  };

  return (
    <ConfirmationModal
      variant="danger"
      maxWidthClassName="max-w-[560px]"
      dataTestId="delete-pipeline-modal"
      title={t('pipeline.delete.title')}
      detail={taskId}
      warning={
        isSuccess && activatedProcesses.length > 0
          ? t('pipeline.delete.warningMessage')
          : t('pipeline.delete.warningMessageNoChains')
      }
      requireConfirmationText={t('pipeline.delete.deleteCommand')}
      confirmationPrompt={t('pipeline.delete.confirmationMessage')}
      confirmationPlaceholder={t('pipeline.delete.confirmationPlaceholder')}
      confirmLabel={t('pipeline.delete.deleteButton')}
      cancelLabel={t('pipeline.delete.cancelButton')}
      confirmInputTestId="confirmation-input"
      confirmButtonTestId="confirm-delete-button"
      cancelButtonTestId="confirmation-cancel-button"
      onConfirm={handleOk}
      onClose={hideModal}
    >
      {/* Loading spinner */}
      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <div className="w-8 h-8 border-2 border-[#56a09a] border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Affected process chains table */}
      {isSuccess && activatedProcesses.length > 0 && (
        <div>
          <p className="text-[13px] font-medium text-[#374151] mb-2">
            {t('pipeline.delete.processName')} ({activatedProcesses.length})
          </p>
          <div className="border border-[#e5e7eb] rounded-[10px] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-[#f9fafb] border-b border-[#e5e7eb]">
                  <th className="text-left px-4 py-2.5 font-medium text-[#374151]">
                    {t('pipeline.delete.processName')}
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#374151]">
                    {t('pipeline.delete.processScheduleIntervalLabel')}
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-[#374151]">
                    {t('pipeline.delete.processStatus')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {activatedProcesses.map(
                  (process: {
                    dag_id: any;
                    name: any;
                    schedule_interval: any;
                    status: any;
                  }) => (
                    <tr
                      key={process.dag_id}
                      className="border-b border-[#e5e7eb] last:border-0"
                    >
                      <td className="px-4 py-2.5 text-[#1f2937]">
                        {process.name}
                      </td>
                      <td className="px-4 py-2.5 text-[#6b7280]">
                        {typeof process.schedule_interval === 'object' &&
                        process.schedule_interval !== null
                          ? ((process.schedule_interval as any).value ??
                            JSON.stringify(process.schedule_interval))
                          : (process.schedule_interval ?? '—')}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[12px] font-medium ${
                            process.status
                              ? 'bg-[#f3f4f6] text-[#6b7280]'
                              : 'bg-[#dcfce7] border border-[#bbf7d0] text-[#166534]'
                          }`}
                        >
                          {process.status
                            ? t('pipeline.delete.inactive')
                            : t('pipeline.delete.active')}
                        </span>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ConfirmationModal>
  );
};
