import React from 'react';
import { Button } from '@tremor/react';
import MergeDataProductModal from '../../../common/components/DataProductsView/MergeDialog';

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
  return (
    <div className="p-6 relative">
      <h1 className="text-3xl font-bold">Merge Data Products</h1>
      <p>Select data products to merge.</p>

      <Button
        onClick={handleOpenModal}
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
      />
    </div>
  );
};

export default MergeDataProduct;
