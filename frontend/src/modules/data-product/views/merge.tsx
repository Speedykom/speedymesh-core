/* eslint-disable no-console */
/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useState, useCallback, useEffect } from 'react';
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

const MergeDataProduct: React.FC<MergeDataProductProps> = ({
  selectedProducts,
  isMergeButtonDisabled,
  handleOpenModal,
  isModalOpen,
  handleCloseModal,
}) => {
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

  useEffect(() => {
    const updatedProducts = selectedProducts.map((product) => {
      return {
        ...product,
        conflicts: product.conflicts?.filter(
          (conflict: string) => !storedTransforms[conflict]
        ),
      };
    });
  }, [storedTransforms, selectedProducts]);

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
      toast.error('Please select at least two data products to merge.', {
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

    // Open the schema harmonization modal for step 1
    handleOpenHarmonizationModal();
  };

  const finalizeMerge = async () => {
    if (!harmonizedSchema) {
      toast.error('No harmonized schema found.', {
        position: 'bottom-right',
        autoClose: 2000,
      });
      return;
    }

    try {
      await mergePipeline({
        name: 'Merged_Pipeline',
        harmonizedSchema: harmonizedSchema,
        transforms: Object.values(storedTransforms),
        dataProducts: selectedProducts.map((p) => ({ name: p.name })),
      });

      toast.success('Merge pipeline created successfully!', {
        position: 'bottom-right',
        autoClose: 2000,
      });
    } catch (error) {
      toast.error('Failed to create merge pipeline.', {
        position: 'bottom-right',
      });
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
