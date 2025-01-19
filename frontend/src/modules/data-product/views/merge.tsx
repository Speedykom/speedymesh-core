import React from 'react';
import { Button } from '@tremor/react';
import MergeDataProductModal from '../../../common/components/DataProductsView/MergeDialog';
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
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();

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

    // Merge schema and transformations
    const mergedSchema = selectedProducts.reduce(
      (acc, product) => {
        acc.sourceSchema = { ...acc.sourceSchema, ...product.harmonizedSchema };
        acc.targetSchema = { ...acc.targetSchema, ...product.harmonizedSchema };
        return acc;
      },
      { sourceSchema: {}, targetSchema: {} }
    );

    const mergedTransforms = selectedProducts.reduce(
      (acc, product) => {
        acc.sourceTransforms = [...acc.sourceTransforms, ...product.transforms];
        acc.targetTransforms = [...acc.targetTransforms, ...product.transforms];
        return acc;
      },
      { sourceTransforms: [], targetTransforms: [] }
    );

    // New merged data product object
    const newDataProduct = {
      name: `Merged Data Product - ${selectedProducts
        .map((product) => product.name)
        .join(' + ')}`,
      harmonizedSchema: mergedSchema,
      transforms: mergedTransforms,
      dataProducts: selectedProducts.map((product) => product.id),
    };

    try {
      await mergePipeline(newDataProduct).unwrap();

      toast.success('Data products merged successfully!', {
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
      handleCloseModal(); // Close modal after success
    } catch (error) {
      toast.error('Failed to merge data products. Please try again.', {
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
    }
  };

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
        handleMerge={handleMerge}
        isMerging={isMerging}
      />
    </div>
  );
};

export default MergeDataProduct;
