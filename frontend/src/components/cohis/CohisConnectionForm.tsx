import React from 'react';
import { TextInput, Button, Card, Badge } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import {
  type CohisConnectionConfig,
  type CohisValidationErrors,
  type CohisDataset,
} from '@/hooks/useCohisIntegration';

interface CohisConnectionFormProps {
  config: CohisConnectionConfig;
  onConfigChange: (config: CohisConnectionConfig) => void;
  onTestConnection: () => Promise<void>;
  isConnecting: boolean;
  isConnected: boolean;
  validationErrors: CohisValidationErrors;
  datasets: CohisDataset[];
  selectedDatasets?: string[];
  onDatasetSelect: (datasetIds: string[]) => void;
}

export const CohisConnectionForm: React.FC<CohisConnectionFormProps> = ({
  config,
  onConfigChange,
  onTestConnection,
  isConnecting,
  isConnected,
  validationErrors,
  datasets,
  selectedDatasets = [],
  onDatasetSelect,
}) => {
  const { t } = useTranslation();

  const handleTokenChange = (value: string) => {
    onConfigChange({ ...config, token: value });
  };

  const handleBaseUrlChange = (value: string) => {
    onConfigChange({ ...config, baseUrl: value });
  };

  const handleDatasetToggle = (datasetId: string) => {
    const isCurrentlySelected = selectedDatasets.includes(datasetId);
    if (isCurrentlySelected) {
      // Remove from selection
      onDatasetSelect(selectedDatasets.filter((id) => id !== datasetId));
    } else {
      // Add to selection
      onDatasetSelect([...selectedDatasets, datasetId]);
    }
  };

  return (
    <div className="space-y-6">
      {/* Connection Configuration */}
      <Card className="p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">
          {t(
            'cohisIntegration.connectionConfig',
            'COHIS Connection Configuration'
          )}
        </h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('cohisIntegration.baseUrl', 'Base URL')}
              <span className="text-red-500 ml-1">*</span>
            </label>
            <TextInput
              type="url"
              value={config.baseUrl}
              onChange={(e) => handleBaseUrlChange(e.target.value)}
              placeholder="https://data.example.com/api/"
              error={!!validationErrors.baseUrl}
              errorMessage={validationErrors.baseUrl}
              className="w-full"
            />
            <p className="text-xs text-gray-500 mt-1">
              {t(
                'cohisIntegration.baseUrlHelp',
                'The base URL of the COHIS API endpoint'
              )}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('cohisIntegration.token', 'Authentication Token')}
              <span className="text-red-500 ml-1">*</span>
            </label>
            <TextInput
              type="password"
              value={config.token}
              onChange={(e) => handleTokenChange(e.target.value)}
              placeholder="Enter your COHIS authentication token"
              error={!!validationErrors.token}
              errorMessage={validationErrors.token}
              className="w-full"
            />
            <p className="text-xs text-gray-500 mt-1">
              {t(
                'cohisIntegration.tokenHelp',
                'Bearer token with read permissions for datasets'
              )}
            </p>
          </div>

          {validationErrors.connection && (
            <div className="bg-red-50 border border-red-200 rounded-md p-3">
              <p className="text-sm text-red-700">
                {validationErrors.connection}
              </p>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button
              onClick={onTestConnection}
              disabled={isConnecting || !config.token || !config.baseUrl}
              loading={isConnecting}
              className="bg-green-600 hover:bg-green-700"
            >
              {isConnecting
                ? t('cohisIntegration.connecting', 'Connecting...')
                : isConnected
                  ? t('cohisIntegration.reconnect', 'Reconnect')
                  : t('cohisIntegration.testConnection', 'Test Connection')}
            </Button>

            {isConnected && (
              <Badge color="green" size="lg">
                {t('cohisIntegration.connected', 'Connected')}
              </Badge>
            )}
          </div>
        </div>
      </Card>

      {/* Dataset Selection */}
      {isConnected && datasets.length > 0 && (
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">
            {t('cohisIntegration.datasetSelection', 'Select Datasets')}
            {selectedDatasets.length > 0 && (
              <span className="ml-2 text-sm text-gray-600">
                ({selectedDatasets.length} selected)
              </span>
            )}
          </h3>

          <div className="grid grid-cols-1 gap-3 max-h-60 overflow-y-auto">
            {datasets.map((dataset) => {
              const isSelected = selectedDatasets.includes(dataset.id);
              return (
                <div
                  key={dataset.id}
                  onClick={() => handleDatasetToggle(dataset.id)}
                  className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleDatasetToggle(dataset.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="text-blue-600 focus:ring-blue-500"
                        />
                        <h4 className="font-medium text-gray-900">
                          {dataset.name}
                        </h4>
                      </div>
                      {dataset.description && (
                        <p className="text-sm text-gray-600 mt-1 ml-6">
                          {dataset.description}
                        </p>
                      )}
                      <div className="flex items-center gap-4 mt-2 text-xs text-gray-500 ml-6">
                        {dataset.category && (
                          <Badge color="gray" size="sm">
                            {dataset.category}
                          </Badge>
                        )}
                        {dataset.recordCount && (
                          <span>{dataset.recordCount} records</span>
                        )}
                        {dataset.lastUpdated && (
                          <span>
                            Updated:{' '}
                            {new Date(dataset.lastUpdated).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                    {isSelected && (
                      <div className="text-blue-500">
                        <svg
                          className="w-5 h-5"
                          fill="currentColor"
                          viewBox="0 0 20 20"
                        >
                          <path
                            fillRule="evenodd"
                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                            clipRule="evenodd"
                          />
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* No datasets found */}
      {isConnected && datasets.length === 0 && (
        <Card className="p-6">
          <div className="text-center text-gray-500">
            <p>
              {t(
                'cohisIntegration.noDatasetsFound',
                'No datasets found in the COHIS system.'
              )}
            </p>
            <p className="text-sm mt-1">
              {t(
                'cohisIntegration.checkPermissions',
                'Please check your token permissions.'
              )}
            </p>
          </div>
        </Card>
      )}
    </div>
  );
};
