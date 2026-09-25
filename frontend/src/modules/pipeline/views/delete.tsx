import { useGetProcessByTaskIdQuery } from '@/modules/process/process';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { DagDetails } from '@/modules/process/interface';
import { useDeletePipelineMutation } from '../pipeline';
import { PageLoader } from '@/common/components/ui/PageLoader';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { Status } from '@/common/components/ui/Status';

type DeletePipelineProps = {
  hideModal: () => void;
  taskId: any;
  onDeleteSuccess?: (deletedPipelineId: string) => void;
  /**
   * ConfirmationModal closes itself right after onConfirm settles (whether it
   * succeeded or not, since this handler never rethrows) — so an inline alert
   * rendered inside this modal would vanish before it could be read. The
   * error is surfaced through this callback instead, so the parent (which
   * stays mounted after the modal closes) can show it.
   */
  onDeleteError?: (message: string) => void;
};

export const DeletePipeline = ({
  hideModal,
  taskId,
  onDeleteSuccess,
  onDeleteError,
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
      onDeleteError?.(t('pipeline.delete.deletionErrorMessage'));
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
      confirmLabel={t('buttons.delete')}
      cancelLabel={t('buttons.cancel')}
      confirmInputTestId="confirmation-input"
      confirmButtonTestId="confirm-delete-button"
      cancelButtonTestId="confirmation-cancel-button"
      onConfirm={handleOk}
      onClose={hideModal}
    >
      {/* Loading spinner */}
      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <PageLoader />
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
                        <Status
                          status={process.status ? 'inactive' : 'active'}
                          label={t(
                            process.status
                              ? 'pipeline.delete.inactive'
                              : 'pipeline.delete.active'
                          )}
                        />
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
