import React from 'react';
import { Button, Card, TextInput } from '@tremor/react';
import { FaArrowsAltH } from 'react-icons/fa';
import Modal from 'react-modal';

interface MergeDataProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDataProducts: any[];
  handleMerge: () => void;
  isMerging: boolean;
  harmonizedSchema: any;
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
  harmonizedSchema,
  pipelineName,
  setPipelineName,
  isPipelineNameValid,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onRequestClose={onClose}
      contentLabel="Merge Data Products Modal"
      className="fixed inset-0 flex items-center justify-center z-50 bg-transparent"
      overlayClassName="fixed inset-0 bg-black bg-opacity-50 z-40"
      closeTimeoutMS={300}
      aria-labelledby="modal-title"
      aria-describedby="modal-description"
    >
      <div className="bg-white p-6 rounded shadow-lg w-[950px] max-h-[90vh] flex flex-col">
        <div className="overflow-y-auto max-h-[70vh] pr-2">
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

            {harmonizedSchema && (
              <div className="space-y-2 mt-4">
                <label className="block text-sm font-bold text-gray-700">
                  Merge Pipeline Name
                </label>
                <TextInput
                  value={pipelineName}
                  onChange={(e) => setPipelineName(e.target.value)}
                  placeholder="Enter pipeline name"
                  className={`mt-1 p-2 border ${isPipelineNameValid ? 'border-green-500' : 'border-red-500'} rounded w-full`}
                />
                {!isPipelineNameValid && pipelineName.length > 0 && (
                  <p className="text-red-500 text-sm mt-1">
                    Invalid characters. Pipeline Name must consist exclusively
                    of alphanumeric characters, dashes, dots and underscores.
                  </p>
                )}
                <h3 className="text-lg font-bold">Harmonized Schema</h3>
                <pre className="bg-gray-100 p-4 text-sm rounded overflow-x-auto max-h-[50vh]">
                  {JSON.stringify(harmonizedSchema, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>

        <div className="py-2 flex justify-end space-x-1">
          <Button variant="primary" onClick={handleMerge} disabled={isMerging}>
            {isMerging ? 'Merging...' : 'Merge'}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default MergeDataProductModal;
