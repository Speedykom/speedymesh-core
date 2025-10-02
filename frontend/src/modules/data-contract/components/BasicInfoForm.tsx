import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { FileText, Settings } from 'lucide-react';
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
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
      <motion.div
        className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-6"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1 }}
      >
        {/* Data Contract Name */}
        <div className="lg:col-span-1 xl:col-span-2 bg-gradient-to-br from-white to-blue-50 border border-blue-200 rounded-xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-blue-100 rounded-lg">
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.sections.contractName')}
            </h3>
          </div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.dataContractName')}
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
            className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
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

        {/* Data Contract Status */}
        <div className="lg:col-span-1 xl:col-span-1 2xl:col-span-2 bg-gradient-to-br from-white to-green-50 border border-green-200 rounded-xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-green-100 rounded-lg">
              <Settings className="w-4 h-4 text-green-600" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.sections.status')}
            </h3>
          </div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.contractStatus')}
          </label>
          <div className="grid grid-cols-1 2xl:grid-cols-3 gap-2">
            {STATUS_OPTIONS.map((status) => {
              const StatusIcon = status.icon;
              const selected = formData.status === status.value;
              return (
                <motion.button
                  key={status.value}
                  onClick={() => onChangeStatus(status.value)}
                  className={`flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                    selected
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-gray-200 hover:border-gray-300 bg-white'
                  }`}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <div className={`w-3 h-3 rounded-full ${status.color}`} />
                  <StatusIcon className="w-3 h-3 sm:w-4 sm:h-4" />
                  <span className="font-medium text-sm sm:text-base">
                    {status.label}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* Data Contract Description */}
      <motion.div
        className="bg-gradient-to-br from-white to-purple-50 border border-purple-200 rounded-xl p-4 sm:p-5 shadow-sm"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
      >
        <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-4">
          {t('dataContract.addDataContract.sections.description')} *
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
          {[
            {
              key: 'purpose' as DescKey,
              label: t('dataContract.addDataContract.labels.purpose'),
              placeholder: t(
                'dataContract.addDataContract.placeholders.purpose'
              ),
            },
            {
              key: 'limitations' as DescKey,
              label: t('dataContract.addDataContract.labels.limitations'),
              placeholder: t(
                'dataContract.addDataContract.placeholders.limitations'
              ),
            },
            {
              key: 'usage' as DescKey,
              label: t('dataContract.addDataContract.labels.usage'),
              placeholder: t('dataContract.addDataContract.placeholders.usage'),
            },
          ].map((field, idx) => (
            <motion.div
              key={field.key}
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 + idx * 0.1 }}
            >
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {field.label}
              </label>
              <textarea
                value={formData.description[field.key]}
                onChange={(e) => onChangeDescription(field.key, e.target.value)}
                placeholder={field.placeholder || ''}
                rows={3}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none"
              />
            </motion.div>
          ))}
        </div>
      </motion.div>
    </div>
  );
};
