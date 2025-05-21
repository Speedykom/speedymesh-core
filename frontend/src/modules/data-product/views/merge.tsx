/* eslint-disable no-console */
/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@tremor/react';
import MergeDataProductModal from '../../../common/components/DataProductsView/MergeDialog';
import HarmonizationModal from '../../../common/components/DataProductsView/HarmonizationModal';
import TransformModal from '../../../common/components/DataProductsView/TransformModal';
import { toast, Slide } from 'react-toastify';
import { useMergePipelineMutation } from '@/modules/pipeline/pipeline';

interface MergeDataProductProps {
  selectedProducts: any[];
  isMergeButtonDisabled: boolean;
  handleOpenModal: () => void;
  isModalOpen: boolean;
  handleCloseModal: () => void;
}

const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

const MergeDataProduct: React.FC<MergeDataProductProps> = ({
  selectedProducts,
  isMergeButtonDisabled,
  handleOpenModal,
  isModalOpen,
  handleCloseModal,
}) => {
  const { t } = useTranslation();
  const [isHarmonizationModalOpen, setIsHarmonizationModalOpen] =
    useState(false);
  const [isTransformModalOpen, setIsTransformModalOpen] = useState(false);
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();
  const [selectedDimension, setSelectedDimension] = useState<string | null>(
    null
  );
  const [storedTransforms, setStoredTransforms] = useState<Record<string, any>>(
    {}
  );
  const [harmonizedSchema, setHarmonizedSchema] = useState<any>(null);
  const [pipelineName, setPipelineName] = useState('');
  const [pipelineNameError, setPipelineNameError] = useState<string | null>(
    null
  );

  const validatePipelineName = (name: string) => {
    if (!name.trim()) {
      return t('dataProductMerge.errors.pipelineRequired');
    }
    if (!permittedCharactersRegex.test(name)) {
      return t('dataProductMerge.errors.invalidCharacters');
    }
    return null;
  };

  const handlePipelineNameChange = (newName: string) => {
    setPipelineName(newName);
    setPipelineNameError(validatePipelineName(newName));
  };

  const handleOpenHarmonizationModal = useCallback(() => {
    setIsHarmonizationModalOpen(true);
  }, []);

  const handleCloseHarmonizationModal = useCallback(() => {
    setIsHarmonizationModalOpen(false);
  }, []);

  const handleOpenTransformModal = useCallback((dimension: string) => {
    setSelectedDimension(dimension);
    setIsTransformModalOpen(true);
  }, []);

  const handleCloseTransformModal = useCallback(() => {
    setSelectedDimension(null);
    setIsTransformModalOpen(false);
  }, []);

  const handleMerge = async () => {
    if (selectedProducts.length < 2) {
      toast.error(t('dataProductMerge.errors.selectAtLeastTwo'), {
        position: 'bottom-right',
        autoClose: 2000,
        hideProgressBar: true,
        closeOnClick: true,
        pauseOnHover: true,
        draggable: false,
        progress: undefined,
        theme: 'colored',
        transition: Slide,
      });
      return;
    }

    handleOpenHarmonizationModal();
  };

  const showToast = (type: 'success' | 'error', message: string) => {
    toast[type](message, {
      position: 'bottom-right',
      autoClose: 2000,
    });
  };

  const finalizeMerge = async () => {
    if (!harmonizedSchema) {
      showToast('error', t('dataProductMerge.errors.noHarmonizedSchema'));
      return;
    }

    const nameError = validatePipelineName(pipelineName);
    if (nameError) {
      setPipelineNameError(nameError);
      showToast('error', nameError);
      return;
    }

    try {
      const response = await mergePipeline({
        name: pipelineName,
        harmonizedSchema: harmonizedSchema,
        transforms: Object.values(storedTransforms),
        dataProducts: selectedProducts.map((p) => ({ name: p.name })),
      });

      if ('data' in response && response.data.status === 'Success') {
        showToast('success', t('dataProductMerge.success.pipelineCreated'));
        window.location.href = `/pipelines/${pipelineName}`;
      } else {
        showToast('error', t('dataProductMerge.errors.mergeFailed'));
      }
    } catch (error) {
      console.error('Error in finalizeMerge:', error);
      showToast('error', t('dataProductMerge.errors.mergeFailed'));
    }
  };

  const handleTransformApply = (dimension: string, transform: any) => {
    console.log(`Applying transform to ${dimension}:`, transform);

    setStoredTransforms((prev) => {
      const updatedTransforms = { ...prev, [dimension]: transform };
      console.log('Updated Stored Transforms:', updatedTransforms);

      return updatedTransforms;
    });
  };

  const storedTransformsSet = new Set<string>(Object.keys(storedTransforms));

  const handleTransformAppliedWrapper = (dimension: string) => {
    handleTransformApply(dimension, storedTransforms[dimension]);
  };

  const handleHarmonizationComplete = (harmonizedSchema: any) => {
    setHarmonizedSchema(harmonizedSchema);
    setIsHarmonizationModalOpen(false);
  };

  return (
    <div className="p-6 relative">
      <MergeDataProductModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        selectedDataProducts={selectedProducts}
        handleMerge={harmonizedSchema ? finalizeMerge : handleMerge}
        isMerging={isMerging}
        harmonizedSchema={harmonizedSchema}
        pipelineName={pipelineName}
        setPipelineName={handlePipelineNameChange}
        isPipelineNameValid={!pipelineNameError}
      />
      <HarmonizationModal
        isOpen={isHarmonizationModalOpen}
        onClose={handleCloseHarmonizationModal}
        selectedDataProducts={selectedProducts}
        isMerging={isMerging}
        handleConflictResolution={handleOpenTransformModal}
        storedTransforms={storedTransforms}
        onTransformApplied={handleTransformAppliedWrapper}
        onHarmonizationComplete={handleHarmonizationComplete}
      />
      <TransformModal
        isOpen={isTransformModalOpen}
        onClose={handleCloseTransformModal}
        dimension={selectedDimension || ''}
        onApply={handleTransformApply}
      />
    </div>
  );
};

export default MergeDataProduct;
