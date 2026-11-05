import { useGetProcessByTaskIdQuery } from '@/modules/process/process';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { DagDetails } from '@/modules/process/interface';
import { formatSchedule } from '@/common/utils/schedule';
import { useDeletePipelineMutation } from '../pipeline';
import DeleteConfirmationModal from '@/common/components/ui/DeleteConfirmationModal';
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
    <DeleteConfirmationModal
      dataTestId="delete-pipeline-modal"
      title={t('pipeline.delete.title')}
      itemName={taskId}
      warning={
        isSuccess && activatedProcesses.length > 0
          ? t('pipeline.delete.warningMessage')
          : t('pipeline.delete.warningMessageNoChains')
      }
      checking={isLoading}
      checkingLabel={t('pipeline.delete.checking')}
      confirmInputTestId="confirmation-input"
      confirmButtonTestId="confirm-delete-button"
      cancelButtonTestId="confirmation-cancel-button"
      onConfirm={handleOk}
      onClose={hideModal}
    >
      {/* Affected process chains table */}
      {isSuccess && activatedProcesses.length > 0 && (
        <div>
          <p className="text-[13px] font-medium text-gray-700 mb-2">
            {t('pipeline.delete.processName')} ({activatedProcesses.length})
          </p>
          <div className="border border-gray-200 rounded-[10px] overflow-hidden">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200">
                  <th className="text-left px-4 py-2.5 font-medium text-gray-700">
                    {t('pipeline.delete.processName')}
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-gray-700">
                    {t('pipeline.delete.processScheduleIntervalLabel')}
                  </th>
                  <th className="text-left px-4 py-2.5 font-medium text-gray-700">
                    {t('pipeline.delete.processStatus')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {activatedProcesses.map(
                  (process: {
                    dag_id: any;
                    name: any;
                    schedule: string | null;
                    status: any;
                  }) => (
                    <tr
                      key={process.dag_id}
                      className="border-b border-gray-200 last:border-0"
                    >
                      <td className="px-4 py-2.5 text-gray-800">
                        {process.name}
                      </td>
                      <td className="px-4 py-2.5 text-gray-500">
                        {formatSchedule(process.schedule, t)}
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
    </DeleteConfirmationModal>
  );
};
