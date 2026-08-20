import type React from 'react';
import { useState, useEffect, useCallback } from 'react';
import { Dialog } from '@headlessui/react';
import { useDropzone, type FileWithPath } from 'react-dropzone';
import { useTranslation } from 'react-i18next';
import { useUploadExternalFilesMutation } from '../pipeline';
import {
  LuX,
  LuUploadCloud,
  LuFile,
  LuCheckCircle,
  LuXCircle,
  LuAlertCircle,
} from 'react-icons/lu';
import { getUploadErrorMessage } from '@/common/utils/uploadError';

export default function UploadFilesModal({
  isOpen,
  setIsOpen,
  uploadSuccess,
  uploadFail,
}: {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  uploadSuccess: () => void;
  uploadFail: () => void;
}) {
  const { t } = useTranslation();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileStatuses, setFileStatuses] = useState<Record<string, string>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<string, number>>(
    {}
  );
  const [uploadExternalFiles, { isLoading }] = useUploadExternalFilesMutation();
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const { acceptedFiles, getRootProps, getInputProps, isDragActive, inputRef } =
    useDropzone({
      accept: {
        'text/csv': ['.csv'],
        'application/vnd.ms-excel': ['.xls'],
        'application/x-ole-storage': ['.xls'],
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
          '.xlsx',
        ],
        'application/xml': ['.xml'],
        'text/xml': ['.xml'],
        'application/json': ['.json'],
        'application/octet-stream': ['.parquet'],
        'text/plain': ['.csv', '.xml', '.json'],
      },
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
      onDropAccepted: () => {
        setUploadError(null);
      },
      validator: (file) => {
        if (!permittedCharactersRegex.test(file.name)) {
          return {
            code: 'invalid-filename',
            message: t('hopUploadModal.invalidFilenameMessage'),
          };
        }
        const allowedExtensions = [
          '.csv',
          '.xls',
          '.xlsx',
          '.xml',
          '.json',
          '.parquet',
        ];
        const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
        if (!allowedExtensions.includes(ext)) {
          return {
            code: 'file-invalid-type',
            message: t('hopUploadModal.validationExtenstion'),
          };
        }
        return null;
      },
    });

  const clearFiles = useCallback(() => {
    setUploadError(null);
    if (inputRef.current) {
      inputRef.current.value = '';
      const event = new Event('change', { bubbles: true });
      inputRef.current.dispatchEvent(event);
    }
  }, [inputRef]);

  useEffect(() => {
    if (isOpen) {
      setUploadError(null);
      setFileStatuses({});
      clearFiles();
    }
  }, [isOpen, clearFiles]);

  const getFileIcon = (fileName: string) => {
    const status = fileStatuses[fileName];
    if (status === 'success') {
      return <LuCheckCircle className="w-4 h-4 text-green-500" />;
    } else if (status === 'error') {
      return <LuXCircle className="w-4 h-4 text-red-500" />;
    }
    return <LuFile className="w-4 h-4 text-gray-400" />;
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return `0 ${t('hopUploadModal.bytes')}`;
    const k = 1024;
    const sizes = [
      t('hopUploadModal.bytes'),
      t('hopUploadModal.kb'),
      t('hopUploadModal.mb'),
      t('hopUploadModal.gb'),
    ];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return (
      Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
    );
  };

  const files = acceptedFiles.map((file: FileWithPath) => (
    <li
      key={file.name}
      className="bg-gray-50 rounded-lg p-3 border border-gray-200"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          {getFileIcon(file.name)}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">
              {file.name}
            </p>
            <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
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
              style={{
                width: `${uploadProgress[file.name]}%`,
              }}
            />
          </div>
        </div>
      )}
    </li>
  ));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (acceptedFiles.length === 0) {
      setUploadError(t('hopUploadModal.validationEmpty'));
      return;
    }

    setUploadError(null);
    const newStatuses: Record<string, string> = {};
    const newProgress: Record<string, number> = {};
    let serverError: string | null = null;

    // Initialize progress for all files
    acceptedFiles.forEach((file) => {
      newProgress[file.name] = 0;
    });
    setUploadProgress(newProgress);

    // Progress simulation interval
    const progressInterval = setInterval(() => {
      setUploadProgress((prev) => {
        const updated = { ...prev };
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
      // Process all files independently and do not short-circuit on one error
      const results = await Promise.allSettled(
        acceptedFiles.map(async (file) => {
          const formData = new FormData();
          formData.append('uploadedFile', file);
          try {
            const response = await uploadExternalFiles(formData).unwrap();
            const statusVal = (response?.status || response?.Status || '')
              .toString()
              .toLowerCase();
            const isOk = response?.success === true || statusVal === 'success';
            newStatuses[file.name] = isOk ? 'success' : 'error';
            setFileStatuses((prev) => ({
              ...prev,
              [file.name]: newStatuses[file.name],
            }));
            setUploadProgress((prev) => ({ ...prev, [file.name]: 100 }));
            return isOk;
          } catch (err) {
            serverError =
              serverError ??
              getUploadErrorMessage(err, t, 'hopUploadModal.uploadError');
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
        uploadSuccess();
        // Close on full success
        clearInterval(progressInterval);
        await new Promise((resolve) => setTimeout(resolve, 600));
        setFileStatuses(newStatuses);
        clearFiles();
        setIsOpen(false);
      } else {
        // Keep modal open, show error summary
        setUploadError(serverError ?? t('hopUploadModal.uploadError'));
        uploadFail();
        clearInterval(progressInterval);
        await new Promise((resolve) => setTimeout(resolve, 600));
        setFileStatuses(newStatuses);
      }
    } catch (error) {
      // Fallback catch, should rarely be hit due to allSettled
      setUploadError(t('hopUploadModal.uploadError'));
      clearInterval(progressInterval);
    }
  }

  const handleClose = () => {
    if (!isLoading) {
      setIsOpen(false);
      clearFiles();
    }
  };

  return (
    <Dialog open={isOpen} onClose={handleClose} className="relative z-[10000]">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        aria-hidden="true"
      />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Dialog.Panel className="bg-white rounded-xl shadow-2xl w-full max-w-lg border border-gray-100">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                  <LuUploadCloud className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <Dialog.Title className="text-lg font-semibold text-gray-900">
                    {t('hopUploadModal.uploadHeader')}
                  </Dialog.Title>
                  <p className="text-sm text-gray-500">
                    {t('hopUploadModal.uploadDescription')}
                  </p>
                </div>
              </div>
              <button
                onClick={handleClose}
                disabled={isLoading}
                className="p-2 hover:bg-gray-100 rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <LuX className="w-5 h-5 text-gray-400" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6">
              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-xl p-8 cursor-pointer transition-all duration-200 ${
                  isDragActive
                    ? 'border-primary bg-primary/5 scale-[1.02]'
                    : 'border-gray-300 hover:border-primary/50 hover:bg-gray-50'
                } ${isLoading ? 'pointer-events-none opacity-50' : ''}`}
              >
                <input {...getInputProps()} />
                <div className="text-center">
                  <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                    <LuUploadCloud
                      className={`w-8 h-8 ${isDragActive ? 'text-primary' : 'text-gray-400'}`}
                    />
                  </div>
                  <p className="text-lg font-medium text-gray-900 mb-2">
                    {isDragActive
                      ? t('hopUploadModal.dropFilesHere')
                      : t('hopUploadModal.uploadFiles')}
                  </p>
                  <p className="text-sm text-gray-500 mb-4">
                    {isDragActive
                      ? t('hopUploadModal.drag')
                      : t('hopUploadModal.dragDescription')}
                  </p>
                  <div className="inline-flex items-center px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary/90 transition-colors duration-200">
                    {t('hopUploadModal.chooseFiles')}
                  </div>
                  <p className="text-xs text-gray-400 mt-3">
                    {t('hopUploadModal.supportedFormats')}
                  </p>
                </div>
              </div>
              {acceptedFiles.length > 0 && (
                <div className="mt-6">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-medium text-gray-900">
                      {t('hopUploadModal.selectedFiles')}
                    </h4>
                    <span className="text-sm text-gray-500">
                      {acceptedFiles.length} {t('hopUploadModal.fileCount')}
                    </span>
                  </div>
                  <ul className="space-y-2 max-h-48 overflow-y-auto">
                    {files}
                  </ul>
                </div>
              )}
              {uploadError && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
                  <LuAlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-red-800">
                      {t('hopUploadModal.uploadError')}
                    </p>
                    <p className="text-sm text-red-600">{uploadError}</p>
                  </div>
                </div>
              )}

              {/* Enhanced Footer */}
              <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-200">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isLoading}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t('hopUploadModal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isLoading || acceptedFiles.length === 0}
                  className={`px-6 py-2 text-sm font-medium text-white rounded-lg transition-all duration-200 ${
                    isLoading || acceptedFiles.length === 0
                      ? 'bg-gray-400 cursor-not-allowed'
                      : 'bg-primary hover:bg-primary/90 shadow-sm hover:shadow-md'
                  }`}
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      {t('hopUploadModal.uploading')}
                    </div>
                  ) : (
                    t('hopUploadModal.uploadBtn')
                  )}
                </button>
              </div>
            </form>
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
