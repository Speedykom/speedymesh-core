import { Table, TableCell, TableHeaderCell, TableRow } from '@tremor/react';
import { useState } from 'react';
import { useUpdateProcessPipelineByIdMutation } from '../../process';
import { PaginatedResponse, PipelineData } from '@/modules/pipeline/interface';
import { QueryActionCreatorResult } from '@reduxjs/toolkit/dist/query/core/buildInitiate';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';

interface DataSourceSelectionProps {
  dagId: string;
  pipeline: string;
  pipelineList: PaginatedResponse<PipelineData>;
  refetch: () => QueryActionCreatorResult<any>;
}

export default function DataSourceSelection({
  dagId,
  pipeline,
  pipelineList,
  refetch,
}: DataSourceSelectionProps) {
  const [newPipeline, setNewPipeline] = useState('');
  const [updatedPipeline, setUpdatedPipeline] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [updateProcessPipelineById] = useUpdateProcessPipelineByIdMutation();
  const { t } = useTranslation();

  return (
    <div className="flex flex-col space-y-3">
      {error && (
        <InlineAlert
          variant="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}
      <div className="flex justify-center">
        <Table className="flex justify-center overflow-visible w-1/2">
          <TableRow className="">
            <TableHeaderCell>
              {t('dataSourceSelection.pipelineUsed')}
            </TableHeaderCell>
            <TableCell>{pipeline.slice(0, -4)}</TableCell>
          </TableRow>
          <TableRow className=" overflow-auto">
            <TableHeaderCell>Pipelines</TableHeaderCell>
            <TableCell className="pb-10">
              <div className="absolute">
                <Dropdown
                  value={newPipeline || null}
                  onChange={setNewPipeline}
                  placeholder={t('dataSourceSelection.piplineTemplate')}
                  searchable
                  options={pipelineList.data
                    .filter((pipeline) => pipeline.check_status === 'success')
                    .map((pipeline) => ({
                      value: pipeline.name,
                      label: pipeline.name,
                    }))}
                />
              </div>
            </TableCell>
          </TableRow>
        </Table>
      </div>
      <div className="flex justify-center">
        <Button
          disabled={newPipeline === ''}
          onClick={() => {
            setError(null);
            updateProcessPipelineById({
              old_pipeline: pipeline,
              new_pipeline: newPipeline,
              dag_id: dagId,
            })
              .then(() => {
                // WARNING !!!
                // The only reason why we're using setTimeout
                // is because Airflow takes time to rescan the dags directory
                // NEED TO BE CHANGED !!!
                setTimeout(() => {
                  refetch();
                  setUpdatedPipeline(newPipeline);
                  setNewPipeline('');
                }, 3000);
              })
              .catch(() => {
                setError(t('dataSourceSelection.errorMessage'));
              });
          }}
        >
          {t('buttons.save')}
        </Button>
      </div>
      {updatedPipeline && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('dataSourceSelection.successTitle')}
          message={t('dataSourceSelection.successMessage')}
          detail={updatedPipeline}
          confirmLabel={t('buttons.close')}
          onClose={() => setUpdatedPipeline(null)}
        />
      )}
    </div>
  );
}
