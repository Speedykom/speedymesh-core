import { useGetProcessByTaskIdQuery } from '@/modules/process/process';
import { toast } from 'react-toastify';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { DagDetails } from '@/modules/process/interface';
import { useDeletePipelineMutation } from '../pipeline';
import { AlertTriangle, Trash2 } from 'lucide-react';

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
  const [confirmationText, setConfirmationText] = useState('');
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
      toast.success(`${t('pipeline.delete.successMessage')}`, {
        position: 'top-right',
      });
      onDeleteSuccess?.(taskId);
    } catch {
      toast.error(`${t('pipeline.delete.deletionErrorMessage')}`, {
        position: 'top-right',
      });
    } finally {
      hideModal();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-col gap-1 pb-4 border-b border-[#e5e7eb]">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 bg-[#fef2f2] rounded-[10px] flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5 text-[#ef4444]" />
          </div>
          <div>
            <h2 className="text-[18px] font-semibold text-[#1f2937] leading-6">
              {t('pipeline.delete.title')}
            </h2>
            <p className="text-[12px] text-[#6b7280]">{taskId}</p>
          </div>
        </div>
      </div>

      {/* Warning bar */}
      <div className="flex items-start gap-3 px-4 py-3 bg-[#fff7ed] border border-[#fed7aa] rounded-[10px]">
        <AlertTriangle className="w-4 h-4 text-[#f97316] shrink-0 mt-0.5" />
        <p className="text-[13px] text-[#9a3412] leading-5">
          {t('pipeline.delete.warningMessage')}
        </p>
      </div>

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

      {/* Confirmation input */}
      <div>
        <p className="text-[13px] text-[#6b7280] leading-5 mb-2">
          {t('pipeline.delete.confirmationMessage')}
        </p>
        {/* Keep this stable element identifier. */}
        <input
          data-testid="confirmation-input"
          placeholder={t('pipeline.delete.confirmationPlaceholder')}
          value={confirmationText}
          onChange={(e) => setConfirmationText(e.target.value)}
          className="w-full h-[42px] px-3 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#ef4444]/20 focus:border-[#ef4444] transition-colors"
        />
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e5e7eb]">
        {/* Keep this stable element identifier. */}
        <button
          data-testid="confirmation-cancel-button"
          type="button"
          onClick={hideModal}
          className="h-[38px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#6b7280] hover:bg-gray-50 hover:text-[#1f2937] transition-colors"
        >
          {t('pipeline.delete.cancelButton')}
        </button>
        {/* Keep this stable element identifier. */}
        <button
          data-testid="confirm-delete-button"
          onClick={handleOk}
          disabled={confirmationText !== t('pipeline.delete.deleteCommand')}
          className="h-[38px] px-5 rounded-[10px] bg-[#ef4444] hover:bg-[#dc2626] text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {t('pipeline.delete.deleteButton')}
        </button>
      </div>
    </div>
  );
};
