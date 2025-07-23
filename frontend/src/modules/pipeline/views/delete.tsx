import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@tremor/react';
import { useDeletePipelineMutation } from '../pipeline';
import { toast } from 'react-toastify';
import { AlertTriangle, Trash2 } from 'lucide-react';

interface DeletePipelineProps {
  hideModal: () => void;
  taskId: string;
  onDeleteSuccess?: () => void;
}

export const DeletePipeline = ({
  hideModal,
  taskId,
  onDeleteSuccess,
}: DeletePipelineProps) => {
  const { t } = useTranslation();
  const [deletePipeline] = useDeletePipelineMutation();
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    try {
      setIsDeleting(true);

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const result = await deletePipeline({
        name: taskId,
        dags: [],
      }).unwrap();

      toast.success(
        t('deletePipeline.successMessage') || 'Pipeline deleted successfully',
        {
          position: 'top-right',
        }
      );

      onDeleteSuccess?.();
      hideModal();
    } catch (error: any) {
      toast.error(
        error?.data?.message ||
          t('deletePipeline.errorMessage') ||
          'Failed to delete pipeline',
        {
          position: 'top-right',
        }
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="w-full h-full flex flex-col justify-between">
      <div className="flex items-center gap-3 mb-4">
        <div className="flex-shrink-0 w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
          <AlertTriangle className="w-5 h-5 text-red-600" />
        </div>
        <div>
          <h3 className="text-lg font-semibold text-gray-900">
            {t('deletePipeline.title') || 'Delete Pipeline'}
          </h3>
        </div>
      </div>

      <div className="flex-1 mb-6">
        <p className="text-sm text-gray-600 mb-3">
          {t('deletePipeline.confirmMessage') ||
            'Are you sure you want to delete this pipeline?'}
        </p>
        <div className="bg-gray-50 rounded-lg p-3 border-l-4 border-red-400">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-red-500" />
            <span className="font-medium text-gray-900">{taskId}</span>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-3">
          {t('deletePipeline.warningMessage') ||
            'This action cannot be undone.'}
        </p>
      </div>

      <div className="flex gap-3 justify-end pt-4 border-t border-gray-100">
        <Button
          variant="secondary"
          onClick={hideModal}
          disabled={isDeleting}
          size="sm"
          className="px-4"
        >
          {t('cancel') || 'Cancel'}
        </Button>

        <Button
          color="red"
          onClick={handleDelete}
          disabled={isDeleting}
          size="sm"
          className="px-4 bg-red-600 hover:bg-red-700 focus:ring-red-500"
          loading={isDeleting}
        >
          <div className="flex items-center gap-2">
            {!isDeleting && <Trash2 className="w-4 h-4" />}
            {isDeleting
              ? t('deleting') || 'Deleting...'
              : t('delete') || 'Delete'}
          </div>
        </Button>
      </div>
    </div>
  );
};
