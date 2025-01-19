import React, { useState, useEffect } from 'react';
import { Button, Card } from '@tremor/react';
import Modal from 'react-modal';

interface HarmonizationModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDataProducts: any[];
  isMerging: boolean;
}

const HarmonizationModal: React.FC<HarmonizationModalProps> = ({
  isOpen,
  onClose,
  selectedDataProducts,
  isMerging,
}) => {
  const [selectedDimensions] = useState<any[]>([]);
  const [dimensionsData, setDimensionsData] = useState<any[]>([]);

  useEffect(() => {
    const allDimensions = selectedDataProducts.map((product) => {
      const dimensions = product.dimensions || [];
      return {
        dataSourceName: product.name,
        dimensions,
      };
    });
    setDimensionsData(allDimensions);
  }, [selectedDataProducts]);

  const handleSubmit = () => {
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onRequestClose={onClose}
      contentLabel="Schema Harmonization"
      className="fixed inset-0 flex items-center justify-center z-50 bg-transparent"
      overlayClassName="fixed inset-0 bg-black bg-opacity-50 z-40"
      closeTimeoutMS={300}
      aria-labelledby="modal-title"
      aria-describedby="modal-description"
    >
      <div className="bg-white p-6 rounded shadow-lg w-[950px]">
        <h1 className="text-3xl font-bold">Schema Harmonization</h1>
        <p>Select the dimensions to harmonize across data products.</p>

        <div className="space-y-4">
          {dimensionsData.map((product, index) => (
            <Card key={index} className="p-4">
              <h3 className="font-bold">{product.dataSourceName}</h3>
              <div>
                {product.dimensions.length > 0 ? (
                  product.dimensions.join(', ')
                ) : (
                  <span>No dimensions available</span>
                )}
              </div>
            </Card>
          ))}
        </div>

        <div className="py-2 flex justify-end space-x-1">
          <Button
            variant="primary"
            onClick={handleSubmit}
            disabled={isMerging || selectedDimensions.length === 0}
          >
            {isMerging ? 'Merging...' : 'Proceed to Merged Result'}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default HarmonizationModal;
