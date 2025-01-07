import { Button, Select, SelectItem, Card } from '@tremor/react';
import { useState } from 'react';
import Modal from 'react-modal';
import { FaArrowsAltH } from 'react-icons/fa';
import { Slide, toast } from 'react-toastify';
import { useMergePipelineMutation } from '@/modules/pipeline/pipeline';

interface MergeDataProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  harmonizedSchema: any;
  transforms: any;
  dataProducts: any[];
  id: string;
  name: string;
  isLoading: boolean;
}

export default function MergeDataProductModal({
  isOpen,
  onClose,
  //harmonizedSchema,
  //transforms,
  dataProducts,
  //id,
  //name,
  isLoading,
}: MergeDataProductModalProps) {
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();

  const handleMerge = async () => {
    if (!source || !target) {
      toast.error('Please select both source and target data products.', {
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

    // Find the selected source and target products from the provided data
    const selectedSource = dataProducts.find(
      (product) => product.id === source
    );
    const selectedTarget = dataProducts.find(
      (product) => product.id === target
    );

    if (!selectedSource || !selectedTarget) {
      toast.error('Invalid source or target data product.', {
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

    const body = {
      name: `${selectedSource.name} + ${selectedTarget.name}`, // Combine names of source and target
      harmonizedSchema: {
        sourceSchema: selectedSource.harmonizedSchema,
        targetSchema: selectedTarget.harmonizedSchema,
      },
      transforms: {
        sourceTransforms: selectedSource.transforms,
        targetTransforms: selectedTarget.transforms,
      },
      dataProducts: {
        source: selectedSource.dataProducts,
        target: selectedTarget.dataProducts,
      },
    };

    try {
      // Send the merge request with the constructed body
      await mergePipeline(body).unwrap();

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
                Please select the source and target data products to merge.
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-sm">Source Data Product</p>
                <p className="text-[#575757] text-sm">Required</p>
              </div>
              <Select
                defaultValue=""
                placeholder="Select Source Data Product"
                onValueChange={(value) => setSource(value)}
              >
                {dataProducts.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name}
                  </SelectItem>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <div className="flex flex-row justify-between">
                <p className="text-[#575757] text-sm">Target Data Product</p>
                <p className="text-[#575757] text-sm">Required</p>
              </div>
              <Select
                defaultValue=""
                placeholder="Select Target Data Product"
                onValueChange={(value) => setTarget(value)}
              >
                {dataProducts.map((product) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name}
                  </SelectItem>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Card className="p-4">
                <div className="flex items-center gap-3">
                  <FaArrowsAltH size={40} />
                  <p>Merge the selected source and target data products.</p>
                </div>
              </Card>
            </div>
          </div>

          <div className="py-2 flex justify-end space-x-1">
            <Button
              variant="primary"
              onClick={handleMerge}
              disabled={isMerging || isLoading}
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
