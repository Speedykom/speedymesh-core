import React from 'react';
import { useTranslation } from 'react-i18next';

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

const STATUS_PILLS = [
  {
    value: 'draft',
    label: 'Draft',
    activeBg: '#F3F4F6',
    activeColor: '#1E2939',
    activeBorder: '#1E2939',
  },
  {
    value: 'active',
    label: 'Active',
    activeBg: '#DCFCE7',
    activeColor: 'rgb(var(--color-primary))',
    activeBorder: 'rgb(var(--color-primary))',
  },
  {
    value: 'deprecated',
    label: 'Deprecated',
    activeBg: '#FEF3C7',
    activeColor: '#D97706',
    activeBorder: '#D97706',
  },
];

const INPUT_CLS =
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors bg-white';

const TEXTAREA_CLS =
  'w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-none';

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

  const DESC_FIELDS: { key: DescKey; label: string; placeholder: string }[] = [
    {
      key: 'purpose',
      label: t('dataContract.addDataContract.labels.purpose'),
      placeholder: t('dataContract.addDataContract.placeholders.purpose') || '',
    },
    {
      key: 'limitations',
      label: t('dataContract.addDataContract.labels.limitations'),
      placeholder:
        t('dataContract.addDataContract.placeholders.limitations') || '',
    },
    {
      key: 'usage',
      label: t('dataContract.addDataContract.labels.usage'),
      placeholder: t('dataContract.addDataContract.placeholders.usage') || '',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Name + Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Contract Name */}
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('dataContract.addDataContract.labels.dataContractName')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={formData.name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder={
              t('dataContract.addDataContract.placeholders.contractName') || ''
            }
            data-testid="dc-name"
            readOnly={readOnlyName}
            aria-invalid={nameInvalid ? 'true' : 'false'}
            aria-describedby={nameInvalid ? 'dc-name-error' : undefined}
            className={`${INPUT_CLS} ${
              readOnlyName
                ? 'bg-gray-100 text-[#717171] cursor-not-allowed'
                : nameInvalid
                  ? 'border-red-400 focus:border-red-400 focus:ring-red-200'
                  : ''
            }`}
          />
          {nameChecking && !nameInvalid && !!formData.name?.trim() && (
            <p className="mt-1 text-[12px] text-[#717171]">
              {t('common.checking')}
            </p>
          )}
          {nameInvalid && (
            <p id="dc-name-error" className="mt-1 text-[12px] text-red-500">
              {nameError}
            </p>
          )}
        </div>

        {/* Status pills */}
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('dataContract.addDataContract.labels.contractStatus')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <div className="flex gap-2 h-[38px] items-center">
            {STATUS_PILLS.map((s) => {
              const isSelected = formData.status === s.value;
              return (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => onChangeStatus(s.value)}
                  data-testid={`dc-status-${s.value}`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: s.activeBg,
                          color: s.activeColor,
                          borderColor: s.activeBorder,
                        }
                      : {}
                  }
                  className={`flex-1 h-[34px] rounded-[6px] text-[13px] font-medium border transition-colors ${
                    isSelected
                      ? ''
                      : 'border-[#EBE6E8] text-[#717171] bg-white hover:border-primary hover:text-primary'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Description */}
      <div className="space-y-4 pt-1">
        <p className="text-[13px] font-medium text-[#0B0B0B]">
          {t('dataContract.addDataContract.sections.description')}{' '}
          <span className="text-red-500">*</span>
        </p>
        {DESC_FIELDS.map((field) => (
          <div key={field.key}>
            <label className="block text-[12px] font-medium text-[#717171] mb-1">
              {field.label}
            </label>
            <textarea
              value={formData.description[field.key]}
              onChange={(e) => onChangeDescription(field.key, e.target.value)}
              placeholder={field.placeholder}
              rows={3}
              className={TEXTAREA_CLS}
              data-testid={`dc-desc-${field.key}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
