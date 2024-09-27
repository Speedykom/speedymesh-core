import { TextInput } from '@tremor/react';
import { ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface OutputPortFormProps {
  formData: {
    placeholderS3Path: string;
    placeholderS3URL: string;
    placeholderFormat: string;
    placeholderDelim: string;
  };
  onFormDataChange: (updatedData: {
    placeholderS3Path: string;
    placeholderS3URL: string;
    placeholderFormat: string;
    placeholderDelim: string;
  }) => void;
}

export default function OutputPortForm({
  formData,
  onFormDataChange,
}: OutputPortFormProps) {
  const { t } = useTranslation();

  const handleChange = (e: any) => {
    const { name, value } = e.target;
    onFormDataChange({ ...formData, [name]: value });
  };

  return (
    <div>
      <div className="absolute top-6 space-y-2">
        <h1 className="font-semibold text-lg">
          {t('createProduct.outputTitle')}
        </h1>
        <p className="text-gray-500">
          {t('createProduct.outputDesc')}{' '}
          <span className="font-semibold">XY</span>
        </p>
      </div>
      <div className="space-y-4 mt-12">
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">
            {t('createProduct.outputTypeLabel')}
          </div>
          <p className="font-normal text-sm text-gray-700">
            S3 Bucket (By Default)
          </p>
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">
            {t('createProduct.outputLocationLabel')}
          </div>
          <TextInput
            className="max-w-xs"
            placeholder={t('createProduct.placeholderS3Path')}
            name="placeholderS3Path"
            onChange={handleChange}
            required
          />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">
            {t('createProduct.outputUrlLabel')}
          </div>
          <TextInput
            className="max-w-xs"
            placeholder={t('createProduct.placeholderS3URL')}
            name="placeholderS3URL"
            onChange={handleChange}
            required
          />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">
            {t('createProduct.outputFormatLabel')}
          </div>
          <TextInput
            className="max-w-xs"
            placeholder={t('createProduct.placeholderFormat')}
            name="placeholderFormat"
            onChange={handleChange}
          />
        </div>
        <div className="space-y-1">
          <div className="font-medium text-sm text-gray-600">
            {t('createProduct.outputDelimLabel')}
          </div>
          <TextInput
            className="max-w-xs"
            placeholder={t('createProduct.placeholderDelim')}
            name="placeholderDelim"
            onChange={handleChange}
          />
        </div>
      </div>
    </div>
  );
}
