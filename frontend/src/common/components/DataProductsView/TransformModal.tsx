import React, { useState } from 'react';
import { Button, Card } from '@tremor/react';
import Modal from 'react-modal';
import { transforms } from '../../utils/transforms';
import { useTranslation } from 'react-i18next';

interface TransformModalProps {
  isOpen: boolean;
  onClose: () => void;
  dimension: string;
  onApply: (dimension: string, transform: any) => void;
}

const TransformModal: React.FC<TransformModalProps> = ({
  isOpen,
  onClose,
  dimension,
  onApply,
}) => {
  const { t } = useTranslation();
  const [selectedTransform, setSelectedTransform] = useState<string | null>(
    null
  );
  const [parameters, setParameters] = useState<Record<string, any>>({});
  const [error, setError] = useState<string | null>(null);

  const handleTransformChange = (transformName: string) => {
    setSelectedTransform(transformName);
    const transform = transforms.find((t) => t.name === transformName);
    if (transform) {
      const defaultParameters = Object.keys(transform.parameters).reduce(
        (acc, paramKey) => ({
          ...acc,
          [paramKey]: paramKey === 'source_field' ? dimension : '',
        }),
        {}
      );
      setParameters(defaultParameters);
      setError(null);
    }
  };

  const handleParameterChange = (paramKey: string, value: string) => {
    setParameters((prev) => ({
      ...prev,
      [paramKey]: value,
    }));
  };

  const handleApply = () => {
    if (!selectedTransform) {
      setError(t('transformModal.selectTransformError'));
      return;
    }

    const transform = transforms.find((t) => t.name === selectedTransform);
    if (!transform) {
      setError(t('transformModal.invalidTransformError'));
      return;
    }

    let appliedParameters = { ...parameters };

    if (selectedTransform === 'delete') {
      appliedParameters = { fields: dimension };
    }

    const missingParameters = Object.keys(transform.parameters).filter(
      (key) =>
        transform.parameters[key].required && !appliedParameters[key]?.trim()
    );

    if (missingParameters.length > 0) {
      setError(
        t('transformModal.missingParametersError', {
          missingParameters: missingParameters.join(', '),
        })
      );
      return;
    }

    onApply(dimension, {
      transform: selectedTransform,
      parameters: appliedParameters,
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onRequestClose={onClose}
      contentLabel={t('transformModal.title')}
      className="fixed inset-0 flex items-center justify-center z-50 bg-transparent"
      overlayClassName="fixed inset-0 bg-black bg-opacity-50 z-40"
      closeTimeoutMS={300}
      aria-labelledby="modal-title"
      aria-describedby="modal-description"
    >
      <div className="bg-white p-6 rounded shadow-lg w-[650px] max-h-[80vh] flex flex-col">
        <h1 className="text-3xl font-bold">{t('transformModal.title')}</h1>
        <p className="mb-4">{t('transformModal.description', { dimension })}</p>

        <div className="overflow-y-auto max-h-[60vh] pr-2">
          <div className="space-y-4">
            {transforms.map((transform) => (
              <Card
                key={transform.name}
                className={`p-4 cursor-pointer ${
                  selectedTransform === transform.name
                    ? 'bg-blue-100 border border-blue-400'
                    : 'hover:bg-gray-100'
                }`}
                onClick={() => handleTransformChange(transform.name)}
              >
                <h3 className="font-bold">{transform.name}</h3>
                <p>{transform.description}</p>
              </Card>
            ))}
          </div>

          {selectedTransform && selectedTransform !== 'delete' && (
            <div className="mt-4 space-y-4">
              <h3 className="text-xl font-bold">
                {t('transformModal.parametersTitle')}
              </h3>
              {transforms.find((t) => t.name === selectedTransform)
                ?.parameters &&
                Object.entries(
                  transforms.find((t) => t.name === selectedTransform)
                    ?.parameters || {}
                ).map(([key, param]) => (
                  <div key={key}>
                    <label className="block font-bold mb-1" htmlFor={key}>
                      {key} {param.required && '*'}
                    </label>
                    <input
                      type="text"
                      id={key}
                      value={parameters[key] || ''}
                      onChange={(e) =>
                        handleParameterChange(key, e.target.value)
                      }
                      placeholder={param.description}
                      className="w-full p-2 border rounded"
                    />
                  </div>
                ))}
            </div>
          )}
        </div>

        {error && <p className="text-red-500 mt-4">{error}</p>}

        <div className="py-4 flex justify-end space-x-2">
          <Button variant="secondary" onClick={onClose}>
            {t('transformModal.cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={handleApply}
            disabled={!selectedTransform}
          >
            {t('transformModal.apply')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default TransformModal;
