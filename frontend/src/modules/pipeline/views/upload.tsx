import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useUploadPipelineMutation } from '../pipeline';
import { severalTeamsMessage } from '../utils/severalTeams';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { UploadZone } from '@/common/components/ui/UploadZone';
import { getUploadErrorMessage } from '@/common/utils/uploadError';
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
    formState: { errors, isValid },
  } = useForm({ mode: 'onChange' });
  const [uploadPipeline, { isLoading }] = useUploadPipelineMutation();
  const { t } = useTranslation();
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
          setSubmitError(
            severalTeamsMessage(res.error) ?? t('pipeline.upload.alreadyExists')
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
          accept={{ 'application/octet-stream': ['.hpl'] }}
          disabled={isLoading}
          onDropAccepted={(dropped) => {
            setAcceptedFiles(dropped);
            setSubmitError(null);
          }}
          onDropRejected={(fileRejections) => {
            const errs = fileRejections.flatMap((fr) => fr.errors);
            if (errs.some((e) => e.code === 'too-many-files')) {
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
      {submitError && (
        <div className="flex items-start gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-[10px]">
          <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <p className="text-[13px] text-red-800 leading-5">{submitError}</p>
        </div>
      )}
    </form>
  );
};
