import React, { useEffect, useState } from 'react';
import { Button, Card } from '@tremor/react';
import Modal from 'react-modal';
import getConfig from 'next/config';
import secureLocalStorage from 'react-secure-storage';

interface HarmonizationModalProps {
  isOpen: boolean;
  onClose: () => void;

  selectedDataProducts: any[];
  isMerging: boolean;
}

const { publicRuntimeConfig } = getConfig();

const HarmonizationModal: React.FC<HarmonizationModalProps> = ({
  isOpen,
  onClose,
  selectedDataProducts,
  isMerging,
}) => {
  const [datasourceInfos, setDatasourceInfos] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const fetchDatasourceInfo = async () => {
        setLoading(true);
        const tokens = secureLocalStorage.getItem('tokens') as {
          accessToken: string;
        };

        if (!tokens || !tokens.accessToken) {
          // eslint-disable-next-line no-console
          console.error('No access token found!');
          setLoading(false);
          return;
        }

        const results = await Promise.all(
          selectedDataProducts.map(async (product) => {
            try {
              const response = await fetch(
                `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/process/datasource/${product.name}/`,
                {
                  headers: {
                    AUTHORIZATION: `Bearer ${tokens.accessToken}`,
                  },
                }
              );

              if (!response.ok) {
                throw new Error('Failed to fetch data');
              }

              const data = await response.json();
              return { name: product.name, data, error: null };
            } catch (err) {
              let errorMessage = 'An unknown error occurred';
              if (err instanceof Error) {
                errorMessage = err.message;
              }
              return { name: product.name, data: null, error: errorMessage };
            }
          })
        );

        setDatasourceInfos(results);
        setLoading(false);
      };

      fetchDatasourceInfo();
    }
  }, [isOpen, selectedDataProducts]);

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

        {loading ? (
          <p>Loading data sources...</p>
        ) : (
          <div className="space-y-4">
            {datasourceInfos.map((info, index) => (
              <Card key={index} className="p-4">
                <h3 className="font-bold">{info.name}</h3>
                {info.error ? (
                  <div className="text-red-500">Error: {info.error}</div>
                ) : (
                  <div>
                    {info.data.last_segment?.dimensions?.length > 0 ? (
                      <span>
                        Dimensions:{' '}
                        {info.data.last_segment.dimensions.join(', ')}
                      </span>
                    ) : (
                      <span>No dimensions available</span>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        <div className="py-2 flex justify-end space-x-1">
          <Button
            variant="primary"
            onClick={handleSubmit}
            disabled={isMerging || loading}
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
