import Drawer from '@/common/components/common/Drawer';
import { Button, TextInput } from '@tremor/react';
import { useDropzone } from 'react-dropzone';
import { useState } from 'react';
import { toast } from 'react-toastify';
import { useForm } from 'react-hook-form';
import { useUploadPipelineMutation } from '../pipeline';
import { useTranslation } from 'react-i18next';
import { LuUploadCloud, LuFileText, LuCheckCircle } from 'react-icons/lu';

interface UploadPipelineProps {
  state: boolean;
  onClose: () => void;
  template: any;
  refetch: () => void;
}

export const UploadPipeline = ({
  state,
  onClose,
  refetch,
}: UploadPipelineProps) => {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ mode: 'onChange' });
  const [uploadPipeline, { isLoading }] = useUploadPipelineMutation();
  const { t } = useTranslation();
  const [acceptedFiles, setAcceptedFiles] = useState<File[]>([]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    maxFiles: 1,
    accept: { 'application/octet-stream': ['.hpl'] },
    onDrop: (files) => setAcceptedFiles(files),
    onDropRejected: (fileRejections) => {
      const errors = fileRejections.flatMap((fr) => fr.errors);
      if (errors.some((e) => e.code === 'too-many-files')) {
        toast.error(t('pipeline.upload.fileUpload.errorTooManyFiles'), {
          position: 'top-right',
        });
      } else if (errors.some((e) => e.code === 'file-invalid-type')) {
        toast.error(t('pipeline.upload.fileUpload.errorInvalidType'), {
          position: 'top-right',
        });
      }
    },
  });

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const onFinish = (value: any) => {
    const file = acceptedFiles[0];
    // Create a FormData object
    const formData = new FormData();
    formData.append('name', value.name);
    formData.append('description', value.description);
    formData.append('uploadedFile', file, file.name);

    uploadPipeline(formData).then((res: any) => {
      if (res.error) {
        const data = res.error;
        const { message } = data;
        toast.error(message, { position: 'top-right' });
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
    onClose();
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return (
      Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
    );
  };

  const footer = (
    <div className="flex flex-col sm:flex-row justify-start space-y-2 sm:space-y-0 sm:space-x-2 px-6 py-4 bg-gray-50 border-t border-gray-200">
      <Button
        type="submit"
        loading={isLoading}
        disabled={
          !!errors.name ||
          !!errors.description ||
          acceptedFiles.length === 0 ||
          isLoading
        }
        className="w-full sm:w-auto bg-primary hover:bg-primary/90 border-0 text-white font-medium px-6 py-2.5 rounded-lg transition-colors duration-200 shadow-sm"
        onClick={handleSubmit((values: any) => onFinish(values))}
      >
        {isLoading ? (
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Uploading...
          </div>
        ) : (
          t('pipeline.upload.fileUpload.upload')
        )}
      </Button>
      <Button
        onClick={cancel}
        disabled={isLoading}
        className="w-full sm:w-auto bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 font-medium px-6 py-2.5 rounded-lg transition-colors duration-200"
      >
        {t('buttons.cancel')}
      </Button>
    </div>
  );

  return (
    <Drawer
      title={t('pipeline.actions.uploadPipeline')}
      isOpen={state}
      onClose={cancel}
      placement="right"
      width={400}
      footer={footer}
    >
      <div className="p-6">
        <form name="upload-pipeline" className="space-y-6">
          <div>
            <label
              className="block text-sm font-medium text-gray-700 mb-2"
              htmlFor="name"
            >
              {t('pipeline.upload.pipelineName')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <TextInput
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
              error={!!errors.name}
              errorMessage={errors?.name?.message?.toString()}
              type="text"
              className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
              placeholder={t('pipeline.upload.enterPipelineName')}
            />
          </div>

          <div>
            <label
              className="block text-sm font-medium text-gray-700 mb-2"
              htmlFor="description"
            >
              {t('pipeline.upload.description')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <TextInput
              {...register('description', {
                required: {
                  value: true,
                  message: t('pipeline.validation.descRequired'),
                },
              })}
              error={!!errors.description}
              errorMessage={errors?.description?.message?.toString()}
              type="text"
              className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
              placeholder={t('pipeline.upload.enterDesc')}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              {t('pipeline.upload.fileUpload.pipelineFile')}{' '}
              <span className="text-red-500">*</span>
            </label>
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
                    ? t('pipeline.upload.fileUpload.dropPipelineFileHere')
                    : t('pipeline.upload.fileUpload.uploadPipelineFile')}
                </p>
                <p className="text-sm text-gray-500 mb-4">
                  {isDragActive
                    ? t('pipeline.upload.fileUpload.releaseToUpload')
                    : t('pipeline.upload.fileUpload.fileUploadDesc')}
                </p>
                <div className="inline-flex items-center px-4 py-2 bg-primary text-white text-sm font-medium rounded-lg hover:bg-primary/90 transition-colors duration-200">
                  {t('pipeline.upload.fileUpload.chooseFile')}
                </div>
                <p className="text-xs text-gray-400 mt-3">
                  {t(
                    'pipeline.upload.fileUpload.supported-formats-hop-files-only'
                  )}
                </p>
              </div>
            </div>

            {acceptedFiles.length > 0 && (
              <div className="mt-4">
                <div className="flex items-center gap-2 mb-3">
                  <LuCheckCircle className="w-5 h-5 text-green-500" />
                  <h4 className="font-medium text-gray-900">
                    {t('pipeline.upload.fileUpload.selectedFiles')}
                  </h4>
                </div>
                <div className="bg-gray-50 rounded-lg p-4 border border-gray-200">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
                      <LuFileText className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">
                        {acceptedFiles[0].name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {formatFileSize(acceptedFiles[0].size)}
                      </p>
                    </div>
                    <div className="flex items-center">
                      <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full font-medium">
                        Ready
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </Drawer>
  );
};
