import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { motion, AnimatePresence } from 'framer-motion';
import { Button, TextInput, Card } from '@tremor/react';
import {
  CheckCircleIcon,
  LinkIcon,
  ExclamationTriangleIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import Layout from '@/common/components/Dashboard/Layout';
import {
  validateCohisUrl,
  validateCohisToken,
  normalizeUrl,
} from '@/utils/validators';

interface CohisFormData {
  endpoint: string;
  token: string;
}

interface Dataset {
  id: string;
  name: string;
  description: string;
  size: string;
  lastUpdated: string;
  recordCount: number;
}

// Mock datasets for demo purposes
const mockDatasets: Dataset[] = [
  {
    id: '1',
    name: 'Health Facilities',
    description: 'Comprehensive data on health facilities across regions',
    size: '2.1 MB',
    lastUpdated: '2 hours ago',
    recordCount: 1247,
  },
  {
    id: '2',
    name: 'Patient Demographics',
    description: 'Population demographics and health indicators',
    size: '5.3 MB',
    lastUpdated: '1 day ago',
    recordCount: 3891,
  },
  {
    id: '3',
    name: 'Disease Surveillance',
    description: 'Real-time disease monitoring and outbreak tracking',
    size: '3.7 MB',
    lastUpdated: '30 minutes ago',
    recordCount: 2156,
  },
];

const CohisIntegration = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('connect');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionSuccess, setConnectionSuccess] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [availableDatasets, setAvailableDatasets] = useState<Dataset[]>([]);
  const [isImporting, setIsImporting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<CohisFormData>();

  // Enhanced validation for COHIS connection with normalized URL
  const validateCohisConnection = async (
    data: CohisFormData
  ): Promise<boolean> => {
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // Normalize the URL for testing
    const normalizedUrl = normalizeUrl(data.endpoint);

    // Mock validation - in real implementation, this would make an actual API call
    const isValidEndpoint =
      normalizedUrl.includes('cohis') ||
      normalizedUrl.includes('localhost') ||
      normalizedUrl.includes('health.example.org') ||
      normalizedUrl.includes('api'); // More flexible validation

    const isValidToken = validateCohisToken(data.token);
    return isValidEndpoint && isValidToken;
  };

  const onSubmit = async (data: CohisFormData) => {
    setIsConnecting(true);
    setConnectionError(null);

    try {
      const isValid = await validateCohisConnection(data);
      if (isValid) {
        setConnectionSuccess(true);
        setAvailableDatasets(mockDatasets);
        setActiveTab('datasets');
      } else {
        setConnectionError(t('cohisIntegration.messages.error'));
      }
    } catch {
      setConnectionError('Connection failed. Please try again.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleImportDatasets = async () => {
    if (availableDatasets.length === 0) return;

    setIsImporting(true);

    try {
      // Simulate import process
      await new Promise((resolve) => setTimeout(resolve, 2000));
      // For whatever reason, if I don't end up being the one implementing this
      // Here are the basic high level steps to follow.
      // In a real implementation, this would:
      // 1. Send all datasets to SpeedyMesh's data ingestion pipeline
      // 2. Create new data products from the COHIS datasets
      // 3. Set up data synchronization for each dataset
      // 4. Navigate to the data products list

      // For now, show a detailed confirmation message
      const totalRecords = availableDatasets.reduce(
        (sum, dataset) => sum + dataset.recordCount,
        0
      );
      const totalSize = availableDatasets.reduce((total, dataset) => {
        const sizeNum = parseFloat(dataset.size);
        return total + sizeNum;
      }, 0);

      const message = `
🎉 Dataset Import Completed!

Imported Datasets: ${availableDatasets.length}
Total Records: ${totalRecords.toLocaleString()}
Total Size: ${totalSize.toFixed(1)} MB

All datasets have been successfully imported into SpeedyMesh as new data products. 
You can find them in your Data Products list and start building analytics on top of them.

Datasets imported:
${availableDatasets.map((d) => `• ${d.name} (${d.recordCount.toLocaleString()} records)`).join('\n')}

Note: This is currently a demo - in the real implementation, this would trigger the actual data import process and create real data products.
      `.trim();

      alert(message);
      handleReset();
    } catch (error) {
      alert('Import failed. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = () => {
    setConnectionSuccess(false);
    setConnectionError(null);
    setAvailableDatasets([]);
    setIsImporting(false);
    setActiveTab('connect');
    reset();
  };

  return (
    <Layout>
      <div className="px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <div className="p-2 bg-[#00764B]/10 rounded-lg">
              <LinkIcon className="w-6 h-6 text-[#00764B]" />
            </div>
            <div>
              <h1 className="text-3xl font-semibold text-gray-900">
                {t('cohisIntegration.title')}
              </h1>
            </div>
          </div>
          <p className="text-gray-600 ml-14">
            {t('cohisIntegration.subtitle')}
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-6">
          <div className="border-b border-gray-200">
            <nav className="-mb-px flex space-x-8">
              <button
                onClick={() => setActiveTab('connect')}
                className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                  activeTab === 'connect'
                    ? 'border-[#00764B] text-[#00764B]'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                {t('cohisIntegration.tabs.connection')}
              </button>
              <button
                onClick={() => connectionSuccess && setActiveTab('datasets')}
                disabled={!connectionSuccess}
                className={`py-2 px-1 border-b-2 font-medium text-sm transition-colors ${
                  activeTab === 'datasets' && connectionSuccess
                    ? 'border-[#00764B] text-[#00764B]'
                    : connectionSuccess
                      ? 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                      : 'border-transparent text-gray-300 cursor-not-allowed'
                }`}
              >
                {t('cohisIntegration.tabs.datasets')}
                {connectionSuccess && availableDatasets.length > 0 && (
                  <span className="ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#00764B] text-white">
                    {availableDatasets.length}
                  </span>
                )}
              </button>
            </nav>
          </div>
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          {activeTab === 'connect' && (
            <motion.div
              key="connect"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
            >
              <div className="max-w-2xl mx-auto">
                <Card className="shadow-sm border border-gray-200">
                  <div className="p-6">
                    <h3 className="text-lg font-semibold text-gray-900 mb-6">
                      {t('cohisIntegration.tabs.connection')} Settings
                    </h3>

                    <form
                      onSubmit={handleSubmit(onSubmit)}
                      className="space-y-6"
                    >
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          {t('cohisIntegration.form.endpointLabel')}
                        </label>
                        <TextInput
                          {...register('endpoint', {
                            required: t(
                              'cohisIntegration.validation.endpointRequired'
                            ),
                            validate: (value) => {
                              if (!validateCohisUrl(value)) {
                                return t(
                                  'cohisIntegration.validation.invalidUrl'
                                );
                              }
                              return true;
                            },
                          })}
                          placeholder={t(
                            'cohisIntegration.form.endpointPlaceholder'
                          )}
                          error={!!errors.endpoint}
                          errorMessage={errors.endpoint?.message}
                          disabled={isConnecting}
                          className="w-full"
                        />
                        <p className="mt-1 text-xs text-gray-500">
                          {t('cohisIntegration.form.endpointHint')}
                        </p>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          {t('cohisIntegration.form.tokenLabel')}
                        </label>
                        <TextInput
                          type="password"
                          {...register('token', {
                            required: t(
                              'cohisIntegration.validation.tokenRequired'
                            ),
                            validate: (value) => {
                              if (!validateCohisToken(value)) {
                                return t(
                                  'cohisIntegration.validation.invalidToken'
                                );
                              }
                              return true;
                            },
                          })}
                          placeholder={t(
                            'cohisIntegration.form.tokenPlaceholder'
                          )}
                          error={!!errors.token}
                          errorMessage={errors.token?.message}
                          disabled={isConnecting}
                          className="w-full"
                        />
                      </div>

                      {connectionError && (
                        <motion.div
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="flex items-start gap-3 p-4 bg-red-50 border border-red-200 rounded-lg"
                        >
                          <ExclamationTriangleIcon className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-medium text-red-800">
                              {t('cohisIntegration.messages.connectionFailed')}
                            </p>
                            <p className="text-sm text-red-700 mt-1">
                              {connectionError}
                            </p>
                          </div>
                        </motion.div>
                      )}

                      {connectionSuccess && (
                        <motion.div
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="flex items-start gap-3 p-4 bg-green-50 border border-green-200 rounded-lg"
                        >
                          <CheckCircleIcon className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-medium text-green-800">
                              {t(
                                'cohisIntegration.messages.connectionSuccessful'
                              )}
                            </p>
                            <p className="text-sm text-green-700 mt-1">
                              {t('cohisIntegration.messages.success')}
                            </p>
                          </div>
                        </motion.div>
                      )}

                      <div className="flex gap-3 pt-4">
                        <Button
                          type="submit"
                          loading={isConnecting}
                          disabled={isConnecting}
                          className="bg-[#00764B] hover:bg-[#005a3a] text-white border-0 px-6"
                        >
                          {isConnecting
                            ? t('cohisIntegration.messages.connecting')
                            : t('cohisIntegration.form.connectButton')}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={handleReset}
                          disabled={isConnecting}
                          className="px-6"
                        >
                          {t('cohisIntegration.form.resetButton')}
                        </Button>
                      </div>
                    </form>
                  </div>
                </Card>
              </div>
            </motion.div>
          )}

          {activeTab === 'datasets' && connectionSuccess && (
            <motion.div
              key="datasets"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
            >
              <Card className="shadow-sm border border-gray-200">
                <div className="p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2">
                      <DocumentTextIcon className="w-5 h-5 text-[#00764B]" />
                      <h3 className="text-lg font-semibold text-gray-900">
                        {t('cohisIntegration.datasets.importConfirmationTitle')}
                      </h3>
                    </div>
                    <Button
                      onClick={handleImportDatasets}
                      loading={isImporting}
                      disabled={isImporting}
                      className="bg-[#00764B] hover:bg-[#005a3a] text-white border-0 px-6"
                    >
                      {isImporting
                        ? t('cohisIntegration.messages.importing')
                        : t('cohisIntegration.datasets.confirmImportButton')}
                    </Button>
                  </div>

                  <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg">
                    <div className="flex items-start gap-3">
                      <CheckCircleIcon className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                      <div>
                        <h4 className="font-medium text-green-800 mb-1">
                          {availableDatasets.length}{' '}
                          {availableDatasets.length !== 1
                            ? 'Datasets'
                            : 'Dataset'}{' '}
                          {t('cohisIntegration.datasets.readyForImportTitle')}
                        </h4>
                        <p className="text-sm text-green-700">
                          {t('cohisIntegration.datasets.readyForImportMessage')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {availableDatasets.map((dataset) => (
                      <div
                        key={dataset.id}
                        className="p-4 border-2 border-[#00764B] bg-green-50/30 rounded-lg"
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              <div className="p-1 bg-[#00764B] rounded-full">
                                <CheckCircleIcon className="w-4 h-4 text-white" />
                              </div>
                              <h4 className="font-semibold text-gray-900">
                                {dataset.name}
                              </h4>
                              <span className="px-3 py-1 bg-[#00764B] text-white text-xs font-medium rounded-full">
                                {t(
                                  'cohisIntegration.datasets.selectedForImport'
                                )}
                              </span>
                            </div>
                            <p className="text-sm text-gray-600 mb-3 ml-7">
                              {dataset.description}
                            </p>
                            <div className="flex items-center gap-4 text-xs text-gray-500 ml-7">
                              <span className="font-medium bg-gray-100 px-2 py-1 rounded">
                                {dataset.recordCount.toLocaleString()}{' '}
                                {t('cohisIntegration.datasets.records')}
                              </span>
                              <span className="font-medium bg-gray-100 px-2 py-1 rounded">
                                {dataset.size}
                              </span>
                              <span className="text-gray-400">
                                {t('cohisIntegration.datasets.updatedAgo')}{' '}
                                {dataset.lastUpdated}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                    <div className="flex items-start gap-2">
                      <svg
                        className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          fillRule="evenodd"
                          d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                          clipRule="evenodd"
                        />
                      </svg>
                      <div>
                        <p className="text-sm font-medium text-blue-800">
                          {t('cohisIntegration.datasets.infoTitle')}
                        </p>
                        <p className="text-sm text-blue-700 mt-1">
                          {t('cohisIntegration.datasets.infoMessage')}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Layout>
  );
};

export default CohisIntegration;
