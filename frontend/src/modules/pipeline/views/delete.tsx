import { useGetProcessByTaskIdQuery } from '@/modules/process/process';
import { toast } from 'react-toastify';
import {
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader } from '@/common/components/Loader';
import { DagDetails } from '@/modules/process/interface';
import { useDeletePipelineMutation } from '../pipeline';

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

  const renderProcessChainData = () => {
    return activatedProcesses.map(
      (process: {
        dag_id: any;
        name: any;
        schedule_interval: any;
        status: any;
      }) => {
        return (
          <TableRow key={process.dag_id}>
            <TableCell className="font-sans">{process.name}</TableCell>
            <TableCell className="whitespace-normal">
              {process.schedule_interval}
            </TableCell>
            {process.status ? (
              <TableCell className="font-sans">
                {t('pipeline.delete.inactive')}
              </TableCell>
            ) : (
              <TableCell className="font-sans">
                {t('pipeline.delete.active')}
              </TableCell>
            )}
          </TableRow>
        );
      }
    );
  };

  const handleOk = async () => {
    const dagIdList = activatedProcesses.map(
      (dag: { dag_id: any }) => dag.dag_id
    );
    //delete pipeline
    try {
      await deleteTask({
        name: taskId,
        dags: dagIdList,
      }).unwrap();

      toast.success(`${t('pipeline.delete.successMessage')}`, {
        position: 'top-right',
      });

      // Call the onDeleteSuccess callback if provided
      onDeleteSuccess?.(taskId);
    } catch (error) {
      toast.error(`${t('pipeline.delete.deletionErrorMessage')}`, {
        position: 'top-right',
      });
    } finally {
      hideModal();
    }
  };

  const handleCancel = () => {
    hideModal();
  };

  return (
    <div className="border-t h-90 w-full">
      <p className="bg-yellow-200 px-3 py-2 rounded-md mt-3 text-gray-500">
        {t('pipeline.delete.warningMessage')}
      </p>
      <div className="mt-5">
        {isLoading && (
          <div className="flex h-96 bg-white shadow-md border rounded-md items-center justify-center">
            <div className="w-16 h-16">
              <Loader />
            </div>
          </div>
        )}
      </div>
      {isSuccess && (
        <div>
          <Card className="bg-white">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>
                    {t('pipeline.delete.processName')}
                  </TableHeaderCell>
                  <TableHeaderCell>
                    {t('pipeline.delete.processScheduleIntervalLabel')}
                  </TableHeaderCell>
                  <TableHeaderCell>
                    {t('pipeline.delete.processStatus')}
                  </TableHeaderCell>
                  <TableHeaderCell />
                </TableRow>
              </TableHead>
              <TableBody>{renderProcessChainData()}</TableBody>
            </Table>
          </Card>
        </div>
      )}
      <div>
        <p className="mt-12 text-gray-500">
          {t('pipeline.delete.confirmationMessage')}
        </p>
        {/* Keep this stable element identifier. */}
        <input
          data-testid="confirmation-input"
          placeholder={t('pipeline.delete.confirmationPlaceholder')}
          value={confirmationText}
          onChange={(e) => setConfirmationText(e.target.value)}
          className="mt-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>
      <div className="mt-8 flex justify-end space-x-2">
        {/* Keep this stable element identifier. */}
        <Button
          data-testid="confirmation-cancel-button"
          type="button"
          className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
          onClick={handleCancel}
        >
          {t('pipeline.delete.cancelButton')}
        </Button>
        {/* Keep this stable element identifier. */}
        <Button
          data-testid="confirm-delete-button"
          onClick={() => handleOk()}
          className="bg-primary text-white border-0 mt-4"
          disabled={confirmationText !== t('pipeline.delete.deleteCommand')}
        >
          {t('pipeline.delete.deleteButton')}
        </Button>
      </div>
    </div>
  );
};
