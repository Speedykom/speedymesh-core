import React from 'react';
import { useTranslation } from 'react-i18next';
import { STATUS_OPTIONS } from '../utils/constants';

type DescKey = 'purpose' | 'limitations' | 'usage';

interface BasicInfoFormProps {
  formData: {
    name: string;
    description: {
      purpose: string;
      limitations: string;
      usage: string;
    };
    status: string;
  };
  onChangeName: (value: string) => void;
  onChangeStatus: (value: string) => void;
  onChangeDescription: (key: DescKey, value: string) => void;
  readOnlyName?: boolean;
  nameInvalid?: boolean;
  nameError?: string;
  nameChecking?: boolean;
}

export const BasicInfoForm: React.FC<BasicInfoFormProps> = ({
  formData,
  onChangeName,
  onChangeStatus,
  onChangeDescription,
  readOnlyName = false,
  nameInvalid = false,
  nameError = '',
  nameChecking = false,
}) => {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      {/* Name + Status row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Contract Name */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('dataContract.addDataContract.labels.dataContractName')} *
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder={
              t('dataContract.addDataContract.placeholders.contractName') || ''
            }
            readOnly={readOnlyName}
            aria-invalid={nameInvalid ? 'true' : 'false'}
            aria-describedby={nameInvalid ? 'dc-name-error' : undefined}
            className={`w-full px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
              readOnlyName
                ? 'border-gray-300 bg-gray-100 text-gray-500 cursor-not-allowed'
                : nameInvalid
                  ? 'border-red-500'
                  : 'border-gray-300'
            }`}
          />
          {nameChecking && !nameInvalid && !!formData.name?.trim() && (
            <p className="mt-1 text-xs text-gray-500">{t('common.checking')}</p>
          )}
          {nameInvalid && (
            <p id="dc-name-error" className="mt-1 text-sm text-red-600">
              {nameError}
            </p>
          )}
        </div>

        {/* Status */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            {t('dataContract.addDataContract.labels.contractStatus')} *
          </label>
          <select
            value={formData.status}
            onChange={(e) => onChangeStatus(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all bg-white"
          >
            <option value="">
              {t('dataContract.addDataContract.placeholders.selectStatus') ||
                'Select status...'}
            </option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Description */}
      <div>
        <p className="text-sm font-medium text-gray-700 mb-3">
          {t('dataContract.addDataContract.sections.description')} *
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            [
              {
                key: 'purpose' as DescKey,
                label: t('dataContract.addDataContract.labels.purpose'),
                placeholder:
                  t('dataContract.addDataContract.placeholders.purpose') || '',
              },
              {
                key: 'limitations' as DescKey,
                label: t('dataContract.addDataContract.labels.limitations'),
                placeholder:
                  t(
                    'dataContract.addDataContract.placeholders.limitations'
                  ) || '',
              },
              {
                key: 'usage' as DescKey,
                label: t('dataContract.addDataContract.labels.usage'),
                placeholder:
                  t('dataContract.addDataContract.placeholders.usage') || '',
              },
            ] as { key: DescKey; label: string; placeholder: string }[]
          ).map((field) => (
            <div key={field.key}>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {field.label}
              </label>
              <textarea
                value={formData.description[field.key]}
                onChange={(e) => onChangeDescription(field.key, e.target.value)}
                placeholder={field.placeholder}
                rows={4}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
