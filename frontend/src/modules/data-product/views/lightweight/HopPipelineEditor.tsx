import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Database, Save, ArrowRight, Info, Check } from 'lucide-react';
import { toast } from 'react-toastify';
import { HopUI } from '@/modules/pipeline/views/HopUI';
import { useCreatePipelineMutation } from '@/modules/pipeline/pipeline';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';

interface HopPipelineEditorProps {
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onChange: (pipelineData: {
    name: string;
    path: string;
    saved: boolean;
  }) => void;
  onNext: () => void;
  errors: Record<string, string>;
  initialPipelineName?: string;
}

const HopPipelineEditor: React.FC<HopPipelineEditorProps> = ({
  onChange,
  onNext,
  errors,
  initialPipelineName = '',
}) => {
  const [pipelineName, setPipelineName] = useState<string>(initialPipelineName);
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [nameError, setNameError] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [createPipeline] = useCreatePipelineMutation();
  const { t } = useTranslation();

  // Same validation regex as in add pipeline sidebar
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=\[\]{}\\|;:'",<>/?]*$/;

  // Handle pipeline name change
  const handlePipelineNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.value;
    setPipelineName(name);

    // Validate pipeline name
    if (!permittedCharactersRegex.test(name)) {
      setNameError(
        t(
          'pipelineInvalidName',
          'Pipeline name cannot contain spaces or special characters'
        )
      );
    } else {
      setNameError('');
    }

    if (isSaved) {
      setIsSaved(false);
      setIsEditing(false);
    }
    updateParent(name, false);
  };

  const updateParent = (name: string, saved: boolean) => {
    onChange({
      name,
      path: `/${name}.hpl`, // Standard Hop pipeline extension
      saved,
    });
  };

  const handleSavePipeline = async () => {
    // Validate pipeline name
    if (!pipelineName.trim() || isSaved) {
      return;
    }

    if (!permittedCharactersRegex.test(pipelineName)) {
      setNameError(
        t(
          'pipelineInvalidName',
          'Pipeline name cannot contain spaces or special characters'
        )
      );
      return;
    }

    setIsLoading(true);

    try {
      // Create pipeline using the same format as the add pipeline sidebar
      const payload = {
        name: pipelineName,
        description: `Pipeline for ${pipelineName} data product`,
        template: 'Blank-Pipeline.hpl',
      };

      // Pass the payload directly now that the API handles both formats
      await createPipeline(payload).unwrap();
      setIsSaved(true);
      setIsEditing(true);
      updateParent(pipelineName, true);
    } catch (error) {
      // Log error to error reporting service in production
      toast.error('Failed to create pipeline. Please try again.', {
        position: 'top-right',
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Handle fullscreen state changes from HopUI
  const handleHopFullscreenChange = (newFullscreenState: boolean) => {
    setIsFullscreen(newFullscreenState);

    // When entering fullscreen, hide scrollbars and add a class to the body
    if (newFullscreenState) {
      document.documentElement.style.overflow = 'hidden';
      document.body.classList.add('hop-pipeline-fullscreen-active');
    } else {
      document.documentElement.style.overflow = '';
      document.body.classList.remove('hop-pipeline-fullscreen-active');
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      document.documentElement.style.overflow = '';
      document.body.classList.remove('hop-pipeline-fullscreen-active');
    };
  }, []);

  return (
    <div className="space-y-6 relative">
      {/* No fullscreen container here - fullscreen is handled by HopUI */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="mb-4">
          <h2 className="text-xl font-semibold text-gray-800 mb-2 flex items-center">
            <Database className="w-5 h-5 text-blue-500 mr-2" />
            {t('lightweightProduct.pipelineStep.title')} - Apache Hop
          </h2>
          <p className="text-gray-600">
            {t('lightweightProduct.pipelineStep.description')}
          </p>
        </div>

        <div className="mb-6">
          <div className="flex justify-between items-center mb-2">
            <label className="block text-sm font-medium text-gray-700">
              Pipeline Name
            </label>
            {isSaved && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                <Check className="w-3 h-3 mr-1" /> Saved
              </span>
            )}
          </div>
          <input
            type="text"
            value={pipelineName}
            onChange={handlePipelineNameChange}
            disabled={isSaved || isLoading}
            placeholder={isSaved ? '' : 'Enter pipeline name...'}
            className={`w-full px-3 py-2 border ${isSaved ? 'bg-gray-100' : ''} ${nameError ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500`}
          />
          {(errors.pipeline || nameError) && (
            <motion.p
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-red-500 text-xs mt-1"
            >
              {nameError || errors.pipeline}
            </motion.p>
          )}

          {!isSaved && (
            <div className="mt-4">
              <button
                onClick={handleSavePipeline}
                disabled={!pipelineName.trim() || !!nameError || isLoading}
                className={`inline-flex items-center px-4 py-2 rounded-md focus:outline-none focus:ring-2 focus:ring-offset-2 ${
                  !pipelineName.trim() || !!nameError
                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                    : 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500'
                }`}
              >
                {isLoading ? (
                  <>
                    <svg
                      className="animate-spin -ml-1 mr-3 h-4 w-4 text-white"
                      xmlns="http://www.w3.org/2000/svg"
                      fill="none"
                      viewBox="0 0 24 24"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      ></circle>
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      ></path>
                    </svg>
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2" />
                    Save Pipeline Name
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        <div className="mb-6">
          <div className="flex justify-between items-center mb-2">
            <label className="block text-sm font-medium text-gray-700">
              Pipeline Editor
            </label>
            <div className="flex space-x-2">
              <button
                onClick={() => setIsPreviewMode(!isPreviewMode)}
                className="text-xs text-blue-600 hover:text-blue-800 flex items-center"
              >
                {isPreviewMode ? 'Edit' : 'Preview'}
              </button>
              {/* Removed fullscreen button - fullscreen is handled by HopUI */}
            </div>
          </div>

          <div className="relative rounded-lg border border-gray-200 overflow-hidden">
            {isEditing ? (
              <HopUI
                name={pipelineName}
                onFullscreenChange={handleHopFullscreenChange}
                initialFullscreen={isFullscreen}
                disableNavigation={true} // Disable navigation in data product context
              />
            ) : pipelineName ? (
              <>
                <div className="h-64 bg-gray-50 flex items-center justify-center">
                  <div className="text-center p-6 bg-white rounded-lg shadow-sm border border-gray-200">
                    <Database className="w-12 h-12 text-blue-500 mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">
                      Pipeline Ready
                    </h3>
                    <p className="text-gray-500 mb-4">
                      Confirm your pipeline name before continuing
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="h-64 bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                  <Database className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">
                    Enter a pipeline name to get started
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <Info className="h-5 w-5 text-blue-400" />
            </div>
            <div className="ml-3">
              <p className="text-sm text-blue-700">
                {isSaved
                  ? 'Pipeline saved! You can now proceed to the next step.'
                  : 'Please save your pipeline before proceeding to the next step.'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex justify-between mt-6">
          <button
            onClick={onNext}
            disabled={!isSaved}
            className={`inline-flex items-center px-4 py-2 rounded-md focus:outline-none focus:ring-2 focus:ring-offset-2 ${
              isSaved
                ? 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500'
                : 'bg-gray-200 text-gray-500 cursor-not-allowed'
            }`}
          >
            <ArrowRight className="w-4 h-4 mr-2" />
            Next: Contract Definition
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export default HopPipelineEditor;
