import React, { useState } from 'react';
import Drawer from '@/common/components/common/Drawer';
import {
  Button,
  MultiSelect,
  MultiSelectItem,
  Textarea,
  TextInput,
} from '@tremor/react';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

interface AddDataContractProps {
  panelState: boolean;
  closePanel: () => void;
}

export const AddDataContract = ({
  panelState,
  closePanel,
}: AddDataContractProps) => {
  const { handleSubmit } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [formData, setFormData] = useState({
    title: '',
    version: '',
    owners: [] as string[],
    description: '',
    freshness: '',
    rowCount: '',
    availability: '',
  });

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));

    // If value is type of string and empty, set error
    if (typeof value == typeof '' && value.trim() === '') {
      setErrors((prevErrors) => ({
        ...prevErrors,
        [key]: `${key} ${t('dataContract.createDataContract.isRequired')}`,
      }));
    } else if (typeof value == typeof [] && value.length === 0) {
      setErrors((prevErrors) => ({
        ...prevErrors,
        [key]: `${key} ${t('dataContract.createDataContract.isRequired')}`,
      }));
    } else {
      setErrors((prevErrors) => {
        // Remove this key from the errors
        delete prevErrors[key];
        return { ...prevErrors };
      });
    }
  };

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const owners: string[] = ['User1', 'User2', 'User3'];

  const footer = (
    <div className="space-x-2 p-2">
      <Button
        className="bg-prim text-white border-0 hover:bg-prim-hover"
        disabled={!!errors.dataContractName}
        onClick={handleSubmit((values) => {
          if (!permittedCharactersRegex.test(values.dataContractName)) {
            toast.error(
              t('dataContract.createDataContract.invalidContractName')
            );
            return;
          }
          // TODO: Add API call to create data contract
        })}
      >
        {t('dataContract.createDataContract.submitButton')}{' '}
      </Button>
      <Button
        className="bg-blue-100 px-4 py-2 text-sm text-blue-900 hover:bg-blue-200 border-0"
        onClick={closePanel}
      >
        {t('dataContract.createDataContract.cancelButton')}
      </Button>
    </div>
  );

  return (
    <Drawer
      title={t('dataContract.createDataContract.drawerTitle')}
      isOpen={panelState}
      onClose={closePanel}
      placement="right"
      width={350}
      footer={footer}
    >
      <div className="w-96 px-3 overflow-y-scroll">
        <div className="flex flex-col space-y-3">
          {/* Title */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractTitleLabel')}
            </label>
            <TextInput
              value={formData.title}
              onChange={(e) => handleInputChange('title', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.title ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.createDataContract.dataContractTitleLabel'
              )}
            />
            {errors.title && (
              <span className="text-red-500 text-sm">{errors.title}</span>
            )}
          </div>

          {/* Version */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractVersionLabel')}
            </label>
            <TextInput
              value={formData.version}
              onChange={(e) => handleInputChange('version', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.version ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.createDataContract.dataContractVersionLabel'
              )}
            />
            {errors.version && (
              <span className="text-red-500 text-sm">{errors.version}</span>
            )}
          </div>

          {/* Select Owners options */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractOwnerLabel')}
            </label>
            <MultiSelect
              value={formData.owners}
              onValueChange={(values) => handleInputChange('owners', values)}
              className={`mt-2 ${errors.owners ? 'border border-red-600' : ''}`}
              placeholder={t(
                'dataContract.createDataContract.dataContractOwnerLabel'
              )}
            >
              {owners.map((owner) => (
                <MultiSelectItem key={owner} value={owner}>
                  {owner}
                </MultiSelectItem>
              ))}
            </MultiSelect>
            {errors.owners && (
              <span className="text-red-500 text-sm">{errors.owners}</span>
            )}
          </div>

          {/* Description */}
          <div className="flex flex-col space-y-1">
            <label>
              {t(
                'dataContract.createDataContract.dataContractDescriptionLabel'
              )}
            </label>
            <Textarea
              value={formData.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              maxLength={100}
              className={`w-full h-12 resize-none ${
                errors.description ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.createDataContract.dataContractDescriptionLabel'
              )}
            />
            {errors.description && (
              <span className="text-red-500 text-sm">{errors.description}</span>
            )}
          </div>

          {/* Freshness */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractFreshnessLabel')}
            </label>
            <TextInput
              value={formData.freshness}
              onChange={(e) => handleInputChange('freshness', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.freshness ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.createDataContract.dataContractFreshnessLabel'
              )}
            />
            {errors.freshness && (
              <span className="text-red-500 text-sm">{errors.freshness}</span>
            )}
          </div>

          {/* RowCount */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractRowCountLabel')}
            </label>
            <TextInput
              value={formData.rowCount}
              onChange={(e) => handleInputChange('rowCount', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.rowCount ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.createDataContract.dataContractRowCountLabel'
              )}
            />
            {errors.rowCount && (
              <span className="text-red-500 text-sm">{errors.rowCount}</span>
            )}
          </div>

          {/* Availability */}
          <div className="flex flex-col space-y-1">
            <label>
              {t(
                'dataContract.createDataContract.dataContractAvailabilityLabel'
              )}
            </label>
            <TextInput
              value={formData.availability}
              onChange={(e) =>
                handleInputChange('availability', e.target.value)
              }
              type="text"
              className={`w-full h-12 ${
                errors.availability ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.createDataContract.dataContractAvailabilityLabel'
              )}
            />
            {errors.availability && (
              <span className="text-red-500 text-sm">
                {errors.availability}
              </span>
            )}
          </div>
        </div>
      </div>
    </Drawer>
  );
};
