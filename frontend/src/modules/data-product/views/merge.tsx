/* eslint-disable @typescript-eslint/no-unused-vars */
import React, { useState, useCallback } from 'react';
import { Button } from '@tremor/react';
import MergeDataProductModal from '../../../common/components/DataProductsView/MergeDialog';
import HarmonizationModal from '../../../common/components/DataProductsView/HarmonizationModal';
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
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();

  const handleOpenHarmonizationModal = useCallback(() => {
    setIsHarmonizationModalOpen(true);
  }, []);

  const handleCloseHarmonizationModal = useCallback(() => {
    setIsHarmonizationModalOpen(false);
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

  return (
    <div className="p-6 relative">
      <h1 className="text-3xl font-bold">Merge Data Products</h1>
      <p>Select data products to merge.</p>

      <Button
        onClick={handleMerge}
        variant="primary"
        className="mt-4"
        disabled={isMergeButtonDisabled}
      >
        Merge Selected Data Products
      </Button>

      <MergeDataProductModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        selectedDataProducts={selectedProducts}
        handleMerge={handleMerge}
        isMerging={isMerging}
      />
      <HarmonizationModal
        isOpen={isHarmonizationModalOpen}
        onClose={handleCloseHarmonizationModal}
        selectedDataProducts={selectedProducts}
        isMerging={isMerging}
      />
    </div>
  );
};

export default MergeDataProduct;
