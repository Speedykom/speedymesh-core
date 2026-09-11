import React from 'react';
import { Card } from '@tremor/react';
import Modal from 'react-modal';
import { useTranslation } from 'react-i18next';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';

interface MergeDataProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDataProducts: any[];
  handleMerge: () => void;
  isMerging: boolean;
  pipelineName: string;
  setPipelineName: (name: string) => void;
  isPipelineNameValid: boolean;
}

const MergeDataProductModal: React.FC<MergeDataProductModalProps> = ({
  isOpen,
  onClose,
  selectedDataProducts,
  handleMerge,
  isMerging,
  pipelineName,
  setPipelineName,
  isPipelineNameValid,
}) => {
  const { t } = useTranslation();

  return (
    <Modal
      isOpen={isOpen}
      onRequestClose={onClose}
      contentLabel={t('mergeDataProductModal.title')}
      className="fixed inset-0 flex items-center justify-center z-[10000] bg-transparent"
      overlayClassName="fixed inset-0 bg-black bg-opacity-50 z-[10000]"
      closeTimeoutMS={300}
      aria-labelledby="modal-title"
      aria-describedby="modal-description"
    >
      <div className="bg-white p-6 rounded shadow-lg w-[950px] max-h-[90vh] flex flex-col">
        <div className="overflow-y-auto max-h-[70vh] pr-2">
          <div className="space-y-4">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold">
                {t('mergeDataProductModal.title')}
              </h1>
              <p className="text-sm">
                {t('mergeDataProductModal.description')}
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-sm">
                  {t('mergeDataProductModal.selectedDataProducts')}
                </p>
              </div>
              {selectedDataProducts.map((product) => (
                <Card key={product.id} className="p-4">
                  <p>{product.name}</p>
                </Card>
              ))}
            </div>

            <div className="space-y-2 mt-4">
              <label className="block text-sm font-bold text-gray-700">
                {t('mergeDataProductModal.mergePipelineName')}
              </label>
              <Input
                value={pipelineName}
                onChange={(e) => setPipelineName(e.target.value)}
                placeholder={t('mergeDataProductModal.enterPipelineName')}
                error={
                  !isPipelineNameValid && pipelineName.length > 0
                    ? t('mergeDataProductModal.invalidPipelineName')
                    : undefined
                }
                inputClassName={
                  isPipelineNameValid && pipelineName.length > 0
                    ? 'border-green-500 focus:border-green-500'
                    : undefined
                }
                className="mt-1"
              />
            </div>
          </div>
        </div>

        <div className="py-2 flex justify-end space-x-1">
          <Button
            variant="primary"
            onClick={handleMerge}
            disabled={isMerging || selectedDataProducts.length < 2}
          >
            {isMerging
              ? t('mergeDataProductModal.merging')
              : t('mergeDataProductModal.merge')}
          </Button>
          <Button variant="neutral" onClick={onClose}>
            {t('buttons.cancel')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default MergeDataProductModal;
