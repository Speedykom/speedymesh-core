import React, { useState, useEffect } from 'react';
import { Dialog } from '@headlessui/react';
import { useDropzone, type FileWithPath } from 'react-dropzone';
import { useTranslation } from 'react-i18next';
import { useUploadExternalFilesMutation } from '../pipeline';

export default function UploadFilesModal({
  isOpen,
  setIsOpen,
  uploadSuccess,
  selectedPipeline,
}: {
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  uploadSuccess: () => void;
  selectedPipeline: string;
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
        return null;
      },
    });

  const clearFiles = () => {
    setUploadError(null);
    if (inputRef.current) {
      inputRef.current.value = '';
      const event = new Event('change', { bubbles: true });
      inputRef.current.dispatchEvent(event);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setUploadError(null);
      setFileStatuses({});
      clearFiles();
    }
  }, [isOpen]);

  const files = acceptedFiles.map((file: FileWithPath) => (
    <li key={file.name} className="mb-3">
      <div
        className={`text-sm ${
          fileStatuses[file.name] === 'success'
            ? 'text-green-600'
            : fileStatuses[file.name] === 'error'
              ? 'text-red-600'
              : 'text-gray-600'
        }`}
      >
        {file.name} - {(file.size / 1024).toFixed(2)} KB (
        {fileStatuses[file.name] || t('hopUploadModal.pending')})
      </div>
      {uploadProgress[file.name] !== undefined && (
        <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1">
          <div
            className={`bg-blue-600 h-1.5 rounded-full transition-all duration-300`}
            style={{
              width: `${uploadProgress[file.name]}%`,
            }}
          ></div>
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
      // Process all files
      await Promise.all(
        acceptedFiles.map(async (file) => {
          try {
            const formData = new FormData();
            formData.append('uploadedFile', file);
            formData.append('pipeline', selectedPipeline);

            const response = await uploadExternalFiles(formData).unwrap();
            newStatuses[file.name] = response.success ? 'success' : 'error';
            setUploadProgress((prev) => ({ ...prev, [file.name]: 100 }));
          } catch (error) {
            newStatuses[file.name] = 'error';
            throw error;
          }
        })
      );

      uploadSuccess();
    } catch (error) {
      setUploadError(t('hopUploadModal.uploadError'));
    } finally {
      clearInterval(progressInterval);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      setFileStatuses(newStatuses);
      clearFiles();
      setIsOpen(false);
    }
  }

  return (
    <Dialog
      open={isOpen}
      onClose={() => !isLoading && setIsOpen(false)}
      className="relative z-50"
    >
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />

      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Dialog.Panel className="bg-white rounded-lg shadow-xl w-full max-w-md">
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <Dialog.Title className="text-lg font-medium">
                {t('hopUploadModal.uploadHeader')}
              </Dialog.Title>

              <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-6 cursor-pointer transition-colors
                  ${
                    isDragActive
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-300 hover:border-gray-400'
                  }`}
              >
                <input {...getInputProps()} />
                <p className="text-center text-gray-600">
                  {isDragActive
                    ? t('hopUploadModal.drag')
                    : t('hopUploadModal.dragAndDrop')}
                </p>
              </div>

              {acceptedFiles.length > 0 && (
                <div className="mt-4">
                  <h4 className="font-medium mb-2">
                    {t('hopUploadModal.selectedFilesLabel')}
                  </h4>
                  <ul className="space-y-1">{files}</ul>
                </div>
              )}

              {uploadError && (
                <div className="text-red-500 text-sm">{uploadError}</div>
              )}

              <div className="flex justify-end gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    clearFiles();
                  }}
                  disabled={isLoading}
                  className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 disabled:opacity-50"
                >
                  {t('hopUploadModal.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isLoading || acceptedFiles.length === 0}
                  className={`px-4 py-2 text-sm text-white rounded-md
                    ${
                      isLoading
                        ? 'bg-blue-400 cursor-not-allowed'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                >
                  {isLoading
                    ? t('hopUploadModal.uploading')
                    : t('hopUploadModal.uploadBtn')}
                </button>
              </div>
            </form>
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
