import React, { useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Database, Save, Info, Check } from 'lucide-react';
import { toast } from 'react-toastify';
import { HopUI } from '@/modules/pipeline/views/HopUI';
import {
  useCreatePipelineMutation,
  useUploadExternalFilesMutation,
} from '@/modules/pipeline/pipeline';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { useDropzone, type FileWithPath } from 'react-dropzone';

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
  pipelineList,
  onChange,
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
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileStatuses, setFileStatuses] = useState<Record<string, string>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>(
    {}
  );
  const [uploadExternalFiles, { isLoading: isUploading }] =
    useUploadExternalFilesMutation();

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
          'pipeline.validation.pipelineInvalidName',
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

  // Inline upload should be visible only if a pipeline exists (created or selected)
  const existsInList = Boolean(
    (pipelineList as any)?.results?.some((p: any) => p?.name === pipelineName)
  );
  const pipelineReady = Boolean(pipelineName) && (isSaved || existsInList);

  // Dropzone setup (same validation/behavior as card modal)
  const { acceptedFiles, getRootProps, getInputProps, isDragActive, inputRef } =
    useDropzone({
      onDropRejected: (fileRejections) => {
        const errors = fileRejections.flatMap((fr) => fr.errors);
        const hasInvalidFilename = errors.some(
          (e) => e.code === 'invalid-filename'
        );
        const hasInvalidType = errors.some(
          (e) => e.code === 'file-invalid-type'
        );
        if (hasInvalidFilename) {
          setUploadError(t('hopUploadModal.validationFilename'));
        } else if (hasInvalidType) {
          setUploadError(t('hopUploadModal.validationExtenstion'));
        } else {
          setUploadError(t('hopUploadModal.uploadError'));
        }
      },
      onDropAccepted: () => setUploadError(null),
      validator: (file) => {
        if (!permittedCharactersRegex.test(file.name)) {
          return {
            code: 'invalid-filename',
            message: t('hopUploadModal.invalidFilenameMessage'),
          };
        }
        return null;
      },
    });

  const clearFiles = useCallback(() => {
    setUploadError(null);
    if (inputRef && inputRef.current) {
      inputRef.current.value = '' as any;
      const event = new Event('change', { bubbles: true });
      inputRef.current.dispatchEvent(event);
    }
    setFileStatuses({});
    setUploadProgress({});
  }, [inputRef]);

  const filesList = acceptedFiles.map((file: FileWithPath) => (
    <li
      key={file.name}
      className="bg-gray-50 rounded-lg p-3 border border-gray-200"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div
            className="w-2 h-2 rounded-full "
            style={{
              backgroundColor:
                fileStatuses[file.name] === 'success'
                  ? '#16a34a'
                  : fileStatuses[file.name] === 'error'
                    ? '#dc2626'
                    : '#9ca3af',
            }}
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">
              {file.name}
            </p>
            <p className="text-xs text-gray-500">
              {(file.size / 1024).toFixed(2)} KB
            </p>
          </div>
        </div>
        <span
          className={`text-xs px-2 py-1 rounded-full font-medium ${
            fileStatuses[file.name] === 'success'
              ? 'bg-green-100 text-green-700'
              : fileStatuses[file.name] === 'error'
                ? 'bg-red-100 text-red-700'
                : 'bg-gray-100 text-gray-600'
          }`}
        >
          {fileStatuses[file.name] === 'success'
            ? t('hopUploadModal.uploaded')
            : fileStatuses[file.name] === 'error'
              ? t('hopUploadModal.failed')
              : t('hopUploadModal.pending')}
        </span>
      </div>
      {uploadProgress[file.name] !== undefined && (
        <div className="mt-2">
          <div className="flex justify-between text-xs text-gray-600 mb-1">
            <span>{t('hopUploadModal.uploading')}</span>
            <span>{Math.round(uploadProgress[file.name])}%</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-primary h-2 rounded-full transition-all duration-300 ease-out"
              style={{ width: `${uploadProgress[file.name]}%` }}
            />
          </div>
        </div>
      )}
    </li>
  ));

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (acceptedFiles.length === 0) {
      setUploadError(t('hopUploadModal.validationEmpty'));
      return;
    }

    setUploadError(null);
    const newStatuses: Record<string, string> = {};
    const newProgress: Record<string, number> = {};

    acceptedFiles.forEach((file) => {
      newProgress[file.name] = 0;
    });
    setUploadProgress(newProgress);

    const progressInterval = window.setInterval(() => {
      setUploadProgress((prev) => {
        const updated = { ...prev } as Record<string, number>;
        Object.keys(updated).forEach((fileName) => {
          if (updated[fileName] < 90) {
            updated[fileName] = Math.min(
              updated[fileName] + Math.random() * 10,
              90
            );
          }
        });
        return updated;
      });
    }, 300);

    try {
      const results = await Promise.allSettled(
        acceptedFiles.map(async (file) => {
          const form = new FormData();
          form.append('uploadedFile', file);
          try {
            const response: any = await uploadExternalFiles(form).unwrap();
            const statusRaw = response?.status ?? response?.Status ?? '';
            const statusVal = statusRaw?.toString?.().toLowerCase?.() || '';
            // If the request resolved (2xx), consider it success by default unless the backend explicitly returns fail/error
            const isExplicitFail =
              statusVal === 'fail' || statusVal === 'error';
            const isOk = !isExplicitFail;
            newStatuses[file.name] = isOk ? 'success' : 'error';
            setFileStatuses((prev) => ({
              ...prev,
              [file.name]: newStatuses[file.name],
            }));
            setUploadProgress((prev) => ({ ...prev, [file.name]: 100 }));
            return isOk;
          } catch (_err) {
            newStatuses[file.name] = 'error';
            setFileStatuses((prev) => ({ ...prev, [file.name]: 'error' }));
            return false;
          }
        })
      );

      const allSucceeded = results.every(
        (r) => r.status === 'fulfilled' && r.value === true
      );
      if (allSucceeded) {
        toast.success(t('pipeline.upload.fileUpload.success'));
      } else {
        setUploadError(t('hopUploadModal.uploadError'));
      }
    } finally {
      window.clearInterval(progressInterval);
      await new Promise((resolve) => setTimeout(resolve, 800));
      setFileStatuses(newStatuses);
    }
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
          'pipeline.validation.pipelineInvalidName',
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
            <Database className="w-5 h-5 text-primary mr-2" />
            {t('lightweightProduct.pipelineStep.title')} - Apache Hop
          </h2>
          <p className="text-gray-600">
            {t('lightweightProduct.pipelineStep.description')}
          </p>
        </div>

        <div className="mb-6" data-testid="pipeline-step">
          <div className="flex justify-between items-center mb-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('lightweightProduct.pipelineStep.nameLabel')}
            </label>
          </div>

          {/* Pipeline selection mode toggle */}
          <div className="flex space-x-4 mb-4">
            <button
              onClick={() => {
                setIsSaved(false);
                setIsEditing(false);
                setPipelineName('');
              }}
              className={`px-3 py-1 rounded-md ${!isSaved ? 'bg-primary/10 text-primary' : 'bg-gray-100 text-gray-600'}`}
              data-testid="pipeline-toggle-create"
            >
              {t('lightweightProduct.pipelineStep.createNewPipeline')}
            </button>
            <button
              onClick={() => setIsEditing(true)}
              className={`px-3 py-1 rounded-md ${isSaved ? 'bg-primary/10 text-primary' : 'bg-gray-100 text-gray-600'}`}
              data-testid="pipeline-toggle-existing"
            >
              {t('lightweightProduct.pipelineStep.useExistingPipeline')}
            </button>
          </div>

          {/* Pipeline selection dropdown when using existing */}
          {isEditing && (
            <select
              value={pipelineName}
              onChange={(e) => {
                const name = e.target.value;
                setPipelineName(name);
                setIsSaved(true);
                updateParent(name, true);
              }}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary mb-4"
              data-testid="pipeline-select"
            >
              <option value="">
                {t('lightweightProduct.pipelineStep.selectPlaceholder')}
              </option>
              {pipelineList?.data?.map((pipeline) => (
                <option key={pipeline.name} value={pipeline.name}>
                  {pipeline.name}
                </option>
              ))}
            </select>
          )}

          {/* Pipeline name input when creating new */}
          {!isEditing && (
            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="block text-sm font-medium text-gray-700">
                  {t('lightweightProduct.pipelineStep.newPipelineName')}
                </label>
                {isSaved && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    <Check className="w-3 h-3 mr-1" />{' '}
                    {t('lightweightProduct.pipelineStep.savedBadge')}
                  </span>
                )}
              </div>
              <input
                type="text"
                value={pipelineName}
                onChange={handlePipelineNameChange}
                disabled={isSaved || isLoading}
                placeholder={
                  isSaved
                    ? ''
                    : t('lightweightProduct.pipelineStep.namePlaceholder')
                }
                className={`w-full px-3 py-2 border ${isSaved ? 'bg-gray-100' : ''} ${nameError ? 'border-red-500' : 'border-gray-300'} rounded-md focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary`}
                data-testid="pipeline-name-input"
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
                    data-testid="pipeline-save"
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
                        {t('lightweightProduct.pipelineStep.saving')}
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4 mr-2" />
                        {t(
                          'lightweightProduct.pipelineStep.savePipelineButton'
                        )}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {pipelineReady && (
          <div className="mb-6">
            <form onSubmit={handleUploadSubmit}>
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-xl p-6 cursor-pointer transition-all duration-200 ${
                  isDragActive
                    ? 'border-primary bg-primary/5'
                    : 'border-gray-300 hover:border-primary/50 hover:bg-gray-50'
                } ${isUploading ? 'pointer-events-none opacity-50' : ''}`}
              >
                <input {...getInputProps()} />
                <div className="text-center">
                  <p className="text-lg font-medium text-gray-900 mb-2">
                    {isDragActive
                      ? t('hopUploadModal.dropFilesHere')
                      : t('hopUploadModal.uploadFiles')}
                  </p>
                  <p className="text-sm text-gray-500">
                    {isDragActive
                      ? t('hopUploadModal.drag')
                      : t('hopUploadModal.dragDescription')}
                  </p>
                </div>
              </div>
              {acceptedFiles.length > 0 && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-medium text-gray-900">
                      {t('hopUploadModal.selectedFiles')}
                    </h4>
                    <span className="text-sm text-gray-500">
                      {acceptedFiles.length} {t('hopUploadModal.fileCount')}
                    </span>
                  </div>
                  <ul className="space-y-2 max-h-48 overflow-y-auto">
                    {filesList}
                  </ul>
                </div>
              )}
              {uploadError && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                  {uploadError}
                </div>
              )}
              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => {
                    clearFiles();
                  }}
                  disabled={isUploading}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
                >
                  {t('hopUploadModal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isUploading || acceptedFiles.length === 0}
                  className={`px-6 py-2 text-sm font-medium text-white rounded-lg ${
                    isUploading || acceptedFiles.length === 0
                      ? 'bg-gray-400 cursor-not-allowed'
                      : 'bg-primary hover:bg-primary/90'
                  }`}
                >
                  {isUploading
                    ? t('hopUploadModal.uploading')
                    : t('hopUploadModal.uploadBtn')}
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="mb-6">
          <div className="flex justify-between items-center mb-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('lightweightProduct.pipelineStep.embeddedEditor')}
            </label>
            <div className="flex space-x-2">
              <button
                onClick={() => setIsPreviewMode(!isPreviewMode)}
                className="text-xs text-primary hover:text-primary/80 flex items-center"
              >
                {isPreviewMode
                  ? t('lightweightProduct.pipelineStep.editLabel')
                  : t('lightweightProduct.pipelineStep.previewLabel')}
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
                    <Database className="w-12 h-12 text-primary mx-auto mb-4" />
                    <h3 className="text-lg font-medium text-gray-900 mb-2">
                      {t('lightweightProduct.pipelineStep.readyTitle')}
                    </h3>
                    <p className="text-gray-500 mb-4">
                      {t('lightweightProduct.pipelineStep.readyMessage')}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <div className="h-64 bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                  <Database className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">
                    {t('lightweightProduct.pipelineStep.emptyMessage')}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 bg-primary/10 border border-primary/20 rounded-lg p-4">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <Info className="h-5 w-5 text-primary" />
            </div>
            <div className="ml-3">
              <p className="text-sm text-primary">
                {isSaved
                  ? t('lightweightProduct.pipelineStep.savedHint')
                  : t('lightweightProduct.pipelineStep.saveHint')}
              </p>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default HopPipelineEditor;
