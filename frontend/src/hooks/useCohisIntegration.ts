import { useState, useCallback } from 'react';
import { toast } from 'react-toastify';
import { useLazyListCohisDatasetsQuery } from '@/modules/pipeline/pipeline';
import {
  validateCohisUrl,
  validateCohisToken,
} from '@/common/utils/formValidators';

export interface CohisDataset {
  id: string;
  name: string;
  description?: string;
  lastUpdated?: string;
  recordCount?: number;
  category?: string;
}

export interface CohisConnectionConfig {
  endpoint: string;
  token: string;
}

export interface CohisValidationErrors {
  endpoint?: string;
  token?: string;
  connection?: string;
}

export const useCohisIntegration = () => {
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [datasets, setDatasets] = useState<CohisDataset[]>([]);
  const [validationErrors, setValidationErrors] =
    useState<CohisValidationErrors>({});

  const [listCohisDatasets] = useLazyListCohisDatasetsQuery();

  const validateConfig = useCallback(
    (config: CohisConnectionConfig): CohisValidationErrors => {
      const errors: CohisValidationErrors = {};

      if (!config.endpoint?.trim()) {
        errors.endpoint = 'COHIS endpoint URL is required';
      } else if (!validateCohisUrl(config.endpoint)) {
        errors.endpoint = 'Please enter a valid COHIS endpoint URL';
      }

      if (!config.token?.trim()) {
        errors.token = 'Authentication token is required';
      } else if (!validateCohisToken(config.token)) {
        errors.token =
          'Token must be at least 8 characters and contain only valid characters';
      }

      return errors;
    },
    []
  );

  const testConnection = useCallback(
    async (config: CohisConnectionConfig): Promise<boolean> => {
      const errors = validateConfig(config);
      setValidationErrors(errors);

      if (Object.keys(errors).length > 0) {
        return false;
      }

      setIsConnecting(true);
      setIsConnected(false);

      try {
        // Use the backend API to test connection by trying to list datasets
        const result = await listCohisDatasets({ token: config.token });

        if (result.error) {
          throw new Error('Failed to connect to COHIS system');
        }

        setIsConnected(true);
        setValidationErrors({});
        toast.success('Successfully connected to COHIS system');
        return true;
      } catch (error) {
        let errorMessage = 'Failed to connect to COHIS system';
        if (error instanceof Error) {
          if (error.message.includes('401')) {
            errorMessage = 'Authentication failed: Invalid token';
          } else if (error.message.includes('403')) {
            errorMessage = 'Access denied: Insufficient permissions';
          } else if (error.message.includes('404')) {
            errorMessage = 'COHIS endpoint not found: Please check the URL';
          } else if (error.message.includes('timeout')) {
            errorMessage = 'Connection timeout: COHIS system is not responding';
          } else {
            errorMessage = error.message;
          }
        }

        setValidationErrors((prev) => ({ ...prev, connection: errorMessage }));
        toast.error(errorMessage);
        return false;
      } finally {
        setIsConnecting(false);
      }
    },
    [validateConfig, listCohisDatasets]
  );

  const fetchDatasets = useCallback(
    async (config: CohisConnectionConfig): Promise<CohisDataset[]> => {
      if (!isConnected) {
        throw new Error('Must establish connection before fetching datasets');
      }

      try {
        const result = await listCohisDatasets({ token: config.token });

        if (result.error) {
          throw new Error('Failed to fetch datasets from COHIS');
        }

        // Transform the backend response to match our interface
        const fetchedDatasets: CohisDataset[] = (result.data || []).map(
          (item: any, index: number) => ({
            id: item.id || `dataset-${index}`,
            name: item.name || item.filename || `Dataset ${index + 1}`,
            description: item.description || '',
            lastUpdated: item.lastUpdated || item.modified_date,
            recordCount: item.recordCount || item.size,
            category: item.category || 'health-data',
          })
        );

        setDatasets(fetchedDatasets);
        return fetchedDatasets;
      } catch (error) {
        toast.error('Failed to fetch available datasets from COHIS');
        throw error;
      }
    },
    [isConnected, listCohisDatasets]
  );

  const reset = useCallback(() => {
    setIsConnecting(false);
    setIsConnected(false);
    setDatasets([]);
    setValidationErrors({});
  }, []);

  return {
    isConnecting,
    isConnected,
    datasets,
    validationErrors,
    testConnection,
    fetchDatasets,
    validateConfig,
    reset,
  };
};
