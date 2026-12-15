import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useUploadPipelineMutation } from '../pipeline';
import { useTranslation } from 'react-i18next';
import { UploadZone } from '@/common/components/ui/UploadZone';
import {
  fileTooLargeMessage,
  getUploadErrorMessage,
} from '@/common/utils/uploadError';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { getPublicEnv } from '@/common/config/public-env';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';

interface UploadPipelineProps {
  hideModal: () => void;
  refetch: () => void;
  onSuccess?: () => void;
  onSubmitStateChange?: (canSubmit: boolean) => void;
  onUploadingChange?: (isUploading: boolean) => void;
}

export const UploadPipeline = ({
  hideModal,
  refetch,
  onSuccess,
  onSubmitStateChange,
  onUploadingChange,
}: UploadPipelineProps) => {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isValid },
  } = useForm({ mode: 'onChange' });
  const [uploadPipeline, { isLoading }] = useUploadPipelineMutation();
  const { t, i18n } = useTranslation();
  const maxFileSize =
    Number(getPublicEnv('NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_BYTES')) || 104857600;
  const [acceptedFiles, setAcceptedFiles] = useState<File[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    onSubmitStateChange?.(isValid && acceptedFiles.length > 0 && !isLoading);
  }, [isValid, acceptedFiles.length, isLoading, onSubmitStateChange]);

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return (
      Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
    );
  };

  const onFinish = (value: any) => {
    const file = acceptedFiles[0];
    // Check file size before uploading
    if (file && file.size > maxFileSize) {
      setSubmitError(
        fileTooLargeMessage(t, file.size, maxFileSize, i18n.language)
      );
      onUploadingChange?.(false);
      return;
    }
    const formData = new FormData();
    formData.append('name', value.name);
    formData.append('description', value.description);
    formData.append('uploadedFile', file, file.name);

    setSubmitError(null);
    onUploadingChange?.(true);

    uploadPipeline(formData).then((res: any) => {
      if (res.error) {
        onUploadingChange?.(false);
        if (res.error.status === 409) {
          const existingName = res.error.data?.existing_name;
          // Shown under the name field, like the other field errors.
          setError(
            'name',
            {
              type: 'server',
              message: existingName
                ? t('pipeline.upload.alreadyExistsNamed', {
                    name: existingName,
                  })
                : t('pipeline.upload.alreadyExists'),
            },
            { shouldFocus: true }
          );
        } else {
          setSubmitError(
            getUploadErrorMessage(
              res.error,
              t,
              'pipeline.upload.fileUpload.error'
            )
          );
        }
        return;
      }
      onUploadingChange?.(false);
      cancel();
      refetch();
      onSuccess?.();
    });
  };

  const cancel = () => {
    reset();
    setAcceptedFiles([]);
    setSubmitError(null);
    hideModal();
  };

  const labelClass = 'block text-[14px] font-medium text-gray-800 mb-2';

  return (
    <form
      id="upload-pipeline-form"
      className="flex flex-col gap-6"
      noValidate
      onSubmit={handleSubmit((values: any) => onFinish(values))}
    >
      {/* Pipeline Name */}
      <Input
        {...register('name', {
          required: {
            value: true,
            message: t('pipeline.validation.pipelineNameRequired'),
          },
          pattern: {
            value: permittedCharactersRegex,
            message: t('pipeline.validation.pipelineInvalidName'),
          },
        })}
        type="text"
        label={t('pipeline.upload.pipelineName')}
        required
        placeholder={t('pipeline.upload.enterPipelineName')}
        error={errors.name?.message?.toString()}
      />

      {/* Description */}
      <Textarea
        {...register('description', {
          required: {
            value: true,
            message: t('pipeline.validation.descRequired'),
          },
        })}
        label={t('pipeline.upload.description')}
        required
        rows={4}
        placeholder={t('pipeline.upload.enterDesc')}
        error={errors.description?.message?.toString()}
      />

      {/* Pipeline File dropzone */}
      <div>
        <label className={labelClass}>
          {t('pipeline.upload.fileUpload.pipelineFile')}{' '}
          <span className="text-red-500">*</span>
        </label>
        <UploadZone
          maxFiles={1}
          maxSize={maxFileSize}
          accept={{ 'application/octet-stream': ['.hpl'] }}
          disabled={isLoading}
          onDropAccepted={(dropped) => {
            setAcceptedFiles(dropped);
            setSubmitError(null);
          }}
          onDropRejected={(fileRejections) => {
            const errs = fileRejections.flatMap((fr) => fr.errors);
            const tooLarge = fileRejections.find((fr) =>
              fr.errors.some((e) => e.code === 'file-too-large')
            );
            if (tooLarge) {
              // Said as soon as the file is picked, not after the user fills
              // in the form and presses Upload; the file is not kept.
              setAcceptedFiles([]);
              setSubmitError(
                fileTooLargeMessage(
                  t,
                  tooLarge.file.size,
                  maxFileSize,
                  i18n.language
                )
              );
            } else if (errs.some((e) => e.code === 'too-many-files')) {
              setSubmitError(t('pipeline.upload.fileUpload.errorTooManyFiles'));
            } else if (errs.some((e) => e.code === 'file-invalid-type')) {
              setSubmitError(t('pipeline.upload.fileUpload.errorInvalidType'));
            }
          }}
          idleLabel={t('pipeline.upload.fileUpload.uploadPipelineFile')}
          dragActiveLabel={t('pipeline.upload.fileUpload.dropPipelineFileHere')}
          helperText={t('pipeline.upload.fileUpload.fileUploadDesc')}
          actionLabel={t('pipeline.upload.fileUpload.chooseFile')}
          files={acceptedFiles.map((file) => ({
            file,
            status: 'success' as const,
          }))}
          formatFileSize={formatFileSize}
        />
      </div>

      {/* Inline error */}
      {submitError && <InlineAlert variant="error" message={submitError} />}
    </form>
  );
};
