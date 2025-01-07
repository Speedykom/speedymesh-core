import { Button, Card } from '@tremor/react';
import Modal from 'react-modal';
import { FaArrowsAltH } from 'react-icons/fa';
import { Slide, toast } from 'react-toastify';
import { useMergePipelineMutation } from '@/modules/pipeline/pipeline';

interface MergeDataProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDataProducts: any[];
}

export default function MergeDataProductModal({
  isOpen,
  onClose,
  selectedDataProducts,
}: MergeDataProductModalProps) {
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();

  const handleMerge = async () => {
    if (selectedDataProducts.length < 2) {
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
    const mergedSchema = selectedDataProducts.reduce(
      (acc, product) => {
        acc.sourceSchema = { ...acc.sourceSchema, ...product.harmonizedSchema };
        acc.targetSchema = { ...acc.targetSchema, ...product.harmonizedSchema };
        return acc;
      },
      { sourceSchema: {}, targetSchema: {} }
    );

    const mergedTransforms = selectedDataProducts.reduce(
      (acc, product) => {
        acc.sourceTransforms = [...acc.sourceTransforms, ...product.transforms];
        acc.targetTransforms = [...acc.targetTransforms, ...product.transforms];
        return acc;
      },
      { sourceTransforms: [], targetTransforms: [] }
    );

    // New merged data product object
    const newDataProduct = {
      name: `Merged Data Product - ${selectedDataProducts
        .map((product) => product.name)
        .join(' + ')}`,
      harmonizedSchema: mergedSchema,
      transforms: mergedTransforms,
      dataProducts: selectedDataProducts.map((product) => product.id),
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
      onClose(); // Close modal after success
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
    <div className="min-h-screen flex items-center justify-center bg-gray-100 absolute top-0 left-0 shadow-inner">
      <Modal
        isOpen={isOpen}
        onRequestClose={onClose}
        contentLabel="Merge Data Products Modal"
        className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50"
        overlayClassName="fixed inset-0 bg-black bg-opacity-50"
        closeTimeoutMS={300}
        aria-labelledby="modal-title"
        aria-describedby="modal-description"
      >
        <div className="bg-white p-6 relative top-7 rounded shadow-lg w-[950px]">
          <div className="space-y-4">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold">Merge Data Products</h1>
              <p className="text-sm">
                You are about to merge the following data products.
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-sm">Selected Data Products</p>
              </div>
              {selectedDataProducts.map((product) => (
                <Card key={product.id} className="p-4">
                  <p>{product.name}</p>
                </Card>
              ))}
            </div>

            <div className="space-y-1">
              <Card className="p-4">
                <div className="flex items-center gap-3">
                  <FaArrowsAltH size={40} />
                  <p>Merge the selected data products.</p>
                </div>
              </Card>
            </div>
          </div>

          <div className="py-2 flex justify-end space-x-1">
            <Button
              variant="primary"
              onClick={handleMerge}
              disabled={isMerging}
            >
              {isMerging ? 'Merging...' : 'Merge'}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
