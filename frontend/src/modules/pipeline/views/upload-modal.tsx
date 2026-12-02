import type React from 'react';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useUploadExternalFilesMutation } from '../pipeline';
import {
  UploadZone,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
import {
  fileTooLargeMessage,
  getUploadErrorMessage,
} from '@/common/utils/uploadError';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { getPublicEnv } from '@/common/config/public-env';
import Modal from '@/common/components/ui/Modal';
import Button from '@/common/components/ui/Button';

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
  const { t, i18n } = useTranslation();
  const maxFileSize =
    Number(getPublicEnv('NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_BYTES')) || 104857600;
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
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('hopUploadModal.uploadHeader')}
      subtitle={t('hopUploadModal.uploadDescription')}
      closeOnEscape={!isLoading}
      closeOnOverlayClick={!isLoading}
      closeOnCloseButton={!isLoading}
      footer={
        <>
          <Button variant="neutral" onClick={handleClose} disabled={isLoading}>
            {t('buttons.cancel')}
          </Button>
          <Button
            type="submit"
            form="upload-files-form"
            variant="primary"
            disabled={isLoading || files.length === 0}
          >
            {isLoading
              ? t('hopUploadModal.uploading')
              : t('hopUploadModal.uploadBtn')}
          </Button>
        </>
      }
    >
      <form id="upload-files-form" onSubmit={handleSubmit}>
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
            if (file.size > maxFileSize) {
              return {
                code: 'file-too-large',
                message: fileTooLargeMessage(
                  t,
                  file.size,
                  maxFileSize,
                  i18n.language
                ),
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
            const hasFileTooLarge = errors.some(
              (e) => e.code === 'file-too-large'
            );
            if (hasFileTooLarge) {
              setUploadError(
                errors.find((e) => e.code === 'file-too-large')?.message ??
                  t('hopUploadModal.uploadError')
              );
            } else if (hasInvalidFilename) {
              setUploadError(t('hopUploadModal.validationFilename'));
            } else if (hasInvalidType) {
              setUploadError(t('hopUploadModal.validationExtenstion'));
            } else {
              setUploadError(t('hopUploadModal.uploadError'));
            }
          }}
          idleLabel={t('hopUploadModal.dragDescription')}
          dragActiveLabel={t('hopUploadModal.dropFilesHere')}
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
          <InlineAlert variant="error" className="mt-4" message={uploadError} />
        )}
      </form>
    </Modal>
  );
}
