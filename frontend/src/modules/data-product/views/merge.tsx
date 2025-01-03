import { useState } from 'react';
import { Button } from '@tremor/react';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import MergeDataProductModal from '../../../common/components/DataProductsView/MergeDialog';

const MergeDataProductView = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const { data: products, isLoading } = useListDataProductsQuery();

  const handleOpenModal = () => {
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
  };

  // Ensure products are loaded before opening the modal
  const selectedProduct = products && products.length > 0 ? products[0] : null;

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold">Merge Data Products</h1>
      <p>Select data products to merge.</p>

      <Button
        onClick={handleOpenModal}
        variant="primary"
        className="mt-4"
        disabled={isLoading || !selectedProduct} // Disable the button while products are loading or no product selected
      >
        Merge Data Products
      </Button>

      {/* Open modal only when products are available */}
      {selectedProduct && (
        <MergeDataProductModal
          isOpen={isModalOpen}
          onClose={handleCloseModal}
          harmonizedSchema={selectedProduct.harmonizedSchema || {}}
          transforms={selectedProduct.transforms || {}}
          dataProducts={products || []}
          id={selectedProduct.id || ''}
          name={selectedProduct.name || ''}
          isLoading={isLoading}
        />
      )}
    </div>
  );
};

export default MergeDataProductView;
