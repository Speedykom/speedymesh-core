import { useState } from 'react';
import { toast } from 'react-toastify';
import { useForm } from 'react-hook-form';
import { useUploadPipelineMutation } from '../pipeline';
import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import { UploadZone } from '@/common/components/ui/UploadZone';

interface UploadPipelineProps {
  hideModal: () => void;
  refetch: () => void;
}

export const UploadPipeline = ({ hideModal, refetch }: UploadPipelineProps) => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ mode: 'onChange' });
  const [uploadPipeline, { isLoading }] = useUploadPipelineMutation();
  const { t } = useTranslation();
  const [acceptedFiles, setAcceptedFiles] = useState<File[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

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
    uploadPipeline(formData).then((res: any) => {
      if (res.error) {
        if (res.error.status === 409) {
          setSubmitError(t('pipeline.upload.alreadyExists'));
        } else {
          setSubmitError(
            res.error.data?.detail ||
              res.error.data?.message ||
              t('pipeline.upload.fileUpload.error')
          );
        }
        return;
      }
      toast.success(t('pipeline.add.pipelineCreatedSuccessfully'), {
        position: 'top-right',
      });
      cancel();
      refetch();
    });
  };

  const cancel = () => {
    reset();
    setAcceptedFiles([]);
    setSubmitError(null);
    hideModal();
  };

  const inputClass =
    'w-full h-[42px] px-[16.8px] bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[rgba(10,10,10,0.5)] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors';
  const labelClass = 'block text-[14px] font-medium text-[#1f2937] mb-2';
  const errorClass = 'text-red-500 text-[12px] mt-1';

  return (
    <form className="flex flex-col gap-6">
      {/* Header */}
      <div className="pb-4 border-b border-[#e5e7eb]">
        <h2 className="text-[20px] font-semibold text-[#111827] leading-7">
          {t('pipeline.actions.uploadPipeline')}
        </h2>
      </div>

      {/* Pipeline Name */}
      <div>
        <label className={labelClass}>
          {t('pipeline.upload.pipelineName')}{' '}
          <span className="text-red-500">*</span>
        </label>
        <input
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
          className={inputClass}
          placeholder={t('pipeline.upload.enterPipelineName')}
        />
        {errors.name && (
          <p className={errorClass}>{errors.name.message?.toString()}</p>
        )}
      </div>

      {/* Description */}
      <div>
        <label className={labelClass}>
          {t('pipeline.upload.description')}{' '}
          <span className="text-red-500">*</span>
        </label>
        <textarea
          {...register('description', {
            required: {
              value: true,
              message: t('pipeline.validation.descRequired'),
            },
          })}
          className="w-full px-[16.8px] pt-[12.8px] bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[rgba(10,10,10,0.5)] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors resize-none"
          style={{ paddingBottom: '72.8px' }}
          placeholder={t('pipeline.upload.enterDesc')}
        />
        {errors.description && (
          <p className={errorClass}>{errors.description.message?.toString()}</p>
        )}
      </div>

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
        <div className="flex items-start gap-3 px-4 py-3 bg-[#fef2f2] border border-[#fecaca] rounded-[10px]">
          <AlertCircle className="w-4 h-4 text-[#ef4444] shrink-0 mt-0.5" />
          <p className="text-[13px] text-[#991b1b] leading-5">{submitError}</p>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center gap-3 pt-4 border-t border-[#e5e7eb]">
        <button
          type="button"
          onClick={cancel}
          disabled={isLoading}
          className="flex-1 h-[42px] rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#1f2937] hover:bg-gray-50 transition-colors disabled:opacity-50"
        >
          {t('buttons.cancel')}
        </button>
        <button
          type="submit"
          disabled={
            !!errors.name ||
            !!errors.description ||
            acceptedFiles.length === 0 ||
            isLoading
          }
          onClick={handleSubmit((values: any) => onFinish(values))}
          className="flex-1 h-[42px] rounded-[10px] bg-[#56a09a] text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#4a908a]"
        >
          {isLoading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              {t('pipeline.upload.fileUpload.upload')}
            </span>
          ) : (
            t('pipeline.upload.fileUpload.upload')
          )}
        </button>
      </div>
    </form>
  );
};
