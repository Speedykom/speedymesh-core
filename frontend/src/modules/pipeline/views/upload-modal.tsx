import type React from 'react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Dialog } from '@headlessui/react';
import { useTranslation } from 'react-i18next';
import { useUploadExternalFilesMutation } from '../pipeline';
import { LuX, LuUploadCloud, LuAlertCircle } from 'react-icons/lu';
import {
  UploadZone,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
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

  const [files, setFiles] = useState<File[]>([]);
  const uploadZoneRef = useRef<UploadZoneHandle>(null);

  const clearFiles = useCallback(() => {
    setUploadError(null);
    setFiles([]);
    uploadZoneRef.current?.clear();
  }, []);

  useEffect(() => {
    if (isOpen) {
      setUploadError(null);
      setFileStatuses({});
      clearFiles();
    }
  }, [isOpen, clearFiles]);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0) {
      setUploadError(t('hopUploadModal.validationEmpty'));
      return;
    }

    setUploadError(null);
    const newStatuses: Record<string, string> = {};
    const newProgress: Record<string, number> = {};
    let serverError: string | null = null;

    // Initialize progress for all files
    files.forEach((file) => {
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
        files.map(async (file) => {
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
              <UploadZone
                ref={uploadZoneRef}
                disabled={isLoading}
                accept={{
                  'text/csv': ['.csv'],
                  'application/vnd.ms-excel': ['.xls'],
                  'application/x-ole-storage': ['.xls'],
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
                    ['.xlsx'],
                  'application/xml': ['.xml'],
                  'text/xml': ['.xml'],
                  'application/json': ['.json'],
                  'application/octet-stream': ['.parquet'],
                  'text/plain': ['.csv', '.xml', '.json'],
                }}
                validator={(file) => {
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
                  const ext = file.name
                    .slice(file.name.lastIndexOf('.'))
                    .toLowerCase();
                  if (!allowedExtensions.includes(ext)) {
                    return {
                      code: 'file-invalid-type',
                      message: t('hopUploadModal.validationExtenstion'),
                    };
                  }
                  return null;
                }}
                onDropAccepted={(accepted) => {
                  setFiles(accepted);
                  setUploadError(null);
                }}
                onDropRejected={(fileRejections) => {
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
                }}
                idleLabel={t('hopUploadModal.uploadFiles')}
                dragActiveLabel={t('hopUploadModal.dropFilesHere')}
                helperText={t('hopUploadModal.dragDescription')}
                dragActiveHelperText={t('hopUploadModal.drag')}
                actionLabel={t('hopUploadModal.chooseFiles')}
                footerText={t('hopUploadModal.supportedFormats')}
                selectedFilesLabel={t('hopUploadModal.selectedFiles')}
                fileCountLabel={t('hopUploadModal.fileCount')}
                statusLabels={{
                  pending: t('hopUploadModal.pending'),
                  success: t('hopUploadModal.uploaded'),
                  error: t('hopUploadModal.failed'),
                }}
                files={files.map((file) => ({
                  file,
                  status: (fileStatuses[file.name] as any) || 'pending',
                  progress: uploadProgress[file.name],
                }))}
                formatFileSize={formatFileSize}
              />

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
                  disabled={isLoading || files.length === 0}
                  className={`px-6 py-2 text-sm font-medium text-white rounded-lg transition-all duration-200 ${
                    isLoading || files.length === 0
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
