import { useState, useCallback } from 'react';
import { toast } from 'react-toastify';
import { useLazyListCohisDatasetsQuery } from '@/modules/pipeline/pipeline';
import { validateCohisToken } from '@/common/utils/formValidators';
import { useTranslation } from 'react-i18next';

export interface CohisDataset {
  id: string;
  name: string;
  description?: string;
  lastUpdated?: string;
  recordCount?: number;
  category?: string;
}

export interface CohisConnectionConfig {
  token: string;
}

export interface CohisValidationErrors {
  token?: string;
  connection?: string;
}

export const useCohisIntegration = () => {
  const { t } = useTranslation();
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [datasets, setDatasets] = useState<CohisDataset[]>([]);
  const [validationErrors, setValidationErrors] =
    useState<CohisValidationErrors>({});

  const [listCohisDatasets] = useLazyListCohisDatasetsQuery();

  const validateConfig = useCallback(
    (config: CohisConnectionConfig): CohisValidationErrors => {
      const errors: CohisValidationErrors = {};

      // Token validation (support both legacy boolean and newer object return types)
      if (!config.token?.trim()) {
        errors.token = 'Authentication token is required';
      } else {
        try {
          const maybe = (validateCohisToken as any)(config.token, t);
          if (typeof maybe === 'boolean') {
            if (!maybe) {
              errors.token =
                'Token must be at least 8 characters and contain only valid characters';
            }
          } else if (maybe && typeof maybe === 'object') {
            if (!maybe.isValid && maybe.error) {
              errors.token = maybe.error as string;
            }
          }
        } catch {
          // Fallback to boolean signature if calling with t fails
          if (!validateCohisToken(config.token, t)) {
            errors.token =
              'Token must be at least 8 characters and contain only valid characters';
          }
        }
      }

      return errors;
    },
    [t]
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
        const result = await listCohisDatasets({
          token: config.token,
        });

        if (result.error) {
          throw new Error('Failed to connect to COHIS system');
        }

        setIsConnected(true);
        setValidationErrors({});

        // Fetch and set datasets immediately after successful connection
        const datasets = result.data || [];
        const fetchedDatasets: CohisDataset[] = datasets.map(
          (fileName: string) => ({
            id: fileName,
            name: fileName.replace('.parquet', ''),
            description: `Parquet dataset: ${fileName}`,
            lastUpdated: new Date().toISOString(),
            recordCount: undefined,
            category: 'parquet-file',
          })
        );
        setDatasets(fetchedDatasets);

        toast.success(t('cohisIntegration.connectionSuccess'));
        return true;
      } catch (error) {
        let errorMessage = t('cohisIntegration.errors.connectionFailed');
        if (error instanceof Error) {
          if (error.message.includes('401')) {
            errorMessage = t('cohisIntegration.errors.invalidToken');
          } else if (error.message.includes('403')) {
            errorMessage = t('cohisIntegration.errors.accessDenied');
          } else if (error.message.includes('404')) {
            errorMessage = t('cohisIntegration.errors.endpointNotFound');
          } else if (error.message.includes('timeout')) {
            errorMessage = t('cohisIntegration.errors.timeout');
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
    [validateConfig, listCohisDatasets, t]
  );

  const fetchDatasets = useCallback(async (): Promise<CohisDataset[]> => {
    // This function is now mainly for manual refresh if needed
    // The main dataset fetching is done in testConnection
    return datasets;
  }, [datasets]);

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
