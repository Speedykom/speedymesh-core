import React, { useState, useEffect } from 'react';
import Drawer from '@/common/components/common/Drawer';
import {
  Button,
  MultiSelect,
  MultiSelectItem,
  Textarea,
  TextInput,
  Select,
  SelectItem,
} from '@tremor/react';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import {
  useGetDataContractQuery,
  useUpdateDataContractMutation,
} from '@/modules/data-contract/data-contract';

interface EditDataContractProps {
  panelState: boolean;
  closePanel: () => void;
}

export const EditDataContract = ({
  panelState,
  closePanel,
}: EditDataContractProps) => {
  const { handleSubmit } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = router.query;

  const {
    data: contractData,
    error,
    isLoading,
  } = useGetDataContractQuery(id as string);
  const [updateDataContract] = useUpdateDataContractMutation();

  const [formData, setFormData] = useState({
    name: '',
    owner_name: '',
    description: '',
    status: '',
    terms_conditions: '',
    schema: { type: '', specification: '' },
    version: '',
    service_level_objectives: { availability: '', retention: '', latency: '' },
    quality_attributes: { accuracy: '' },
    consumers: [] as string[],
    data_product: { id: '', name: '', description: '' },
  });

  const [errors] = useState<{ [key: string]: string }>({});

  const statuses: string[] = ['Active', 'Inactive', 'Pending'];
  const consumersList: string[] = ['Consumer1', 'Consumer2', 'Consumer3'];

  // Load existing contract data
  useEffect(() => {
    if (contractData) {
      setFormData({
        name: contractData.name,
        owner_name: contractData.owner_name,
        description: contractData.description,
        status: contractData.status,
        terms_conditions: contractData.terms_conditions,
        schema: contractData.schema || { type: '', specification: '' },
        version: contractData.version,
        service_level_objectives: contractData.service_level_objectives || {
          availability: '',
          retention: '',
          latency: '',
        },
        quality_attributes: contractData.quality_attributes || { accuracy: '' },
        consumers: contractData.consumers || [],
        data_product: contractData.data_product || {
          id: '',
          name: '',
          description: '',
        },
      });
    }
  }, [contractData]);

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
  };

  const handleSave = async () => {
    if (!formData.name || !formData.owner_name || !formData.version) {
      toast.error(t('dataContract.editDataContract.validationError'));
      return;
    }

    try {
      await updateDataContract({
        id: id as string,
        body: formData,
      }).unwrap();
      toast.success(t('dataContract.editDataContract.successMessage'));
      closePanel();
    } catch (err) {
      toast.error(t('dataContract.editDataContract.errorMessage'));
    }
  };

  if (isLoading) {
    return <p>{t('dataContract.loading')}</p>;
  }

  if (error) {
    return <p>{t('dataContract.errorLoadingContract')}</p>;
  }

  return (
    <Drawer
      title={t('dataContract.editDataContract.drawerTitle')}
      isOpen={panelState}
      onClose={closePanel}
      placement="right"
      width={350}
      footer={
        <div className="space-x-2 p-2">
          <Button
            className="bg-slate-400 hover:bg-slate-600 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
            onClick={closePanel}
          >
            {t('dataContract.editDataContract.cancelButton')}
          </Button>
          <Button
            className="bg-green-500 hover:bg-green-800 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
            onClick={handleSubmit(handleSave)}
          >
            {t('dataContract.editDataContract.saveButton')}
          </Button>
        </div>
      }
    >
      <div className="w-96 px-3">
        <div className="flex flex-col space-y-5">
          {/* Name */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractNameLabel')}
            </label>
            <TextInput
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              type="text"
              className={`w-full h-12 ${errors.name ? 'border border-red-600' : ''}`}
              placeholder={t(
                'dataContract.createDataContract.dataContractNameLabel'
              )}
            />
            {errors.name && (
              <span className="text-red-500 text-sm">{errors.name}</span>
            )}
          </div>

          {/* Owner Name */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractOwnerLabel')}
            </label>
            <TextInput
              value={formData.owner_name}
              onChange={(e) => handleInputChange('owner_name', e.target.value)}
              type="text"
              className={`w-full h-12 ${errors.owner_name ? 'border border-red-600' : ''}`}
              placeholder={t(
                'dataContract.createDataContract.dataContractOwnerLabel'
              )}
            />
            {errors.owner_name && (
              <span className="text-red-500 text-sm">{errors.owner_name}</span>
            )}
          </div>

          {/* Status */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractStatusLabel')}
            </label>
            <Select
              value={formData.status}
              onValueChange={(value) => handleInputChange('status', value)}
              className={`w-full ${errors.status ? 'border border-red-600' : ''}`}
            >
              {statuses.map((status) => (
                <SelectItem key={status} value={status}>
                  {status}
                </SelectItem>
              ))}
            </Select>
            {errors.status && (
              <span className="text-red-500 text-sm">{errors.status}</span>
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
              className={`w-full h-12 ${errors.version ? 'border border-red-600' : ''}`}
              placeholder={t(
                'dataContract.createDataContract.dataContractVersionLabel'
              )}
            />
            {errors.version && (
              <span className="text-red-500 text-sm">{errors.version}</span>
            )}
          </div>

          {/* Terms & Conditions */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractTermsLabel')}
            </label>
            <Textarea
              value={formData.terms_conditions}
              onChange={(e) =>
                handleInputChange('terms_conditions', e.target.value)
              }
              maxLength={300}
              className={`w-full h-12 resize-none ${errors.terms_conditions ? 'border border-red-600' : ''}`}
              placeholder={t(
                'dataContract.createDataContract.dataContractTermsLabel'
              )}
            />
            {errors.terms_conditions && (
              <span className="text-red-500 text-sm">
                {errors.terms_conditions}
              </span>
            )}
          </div>

          {/* Schema */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractSchemaLabel')}
            </label>
            <Textarea
              value={formData.schema.specification}
              onChange={(e) =>
                handleInputChange('schema', {
                  ...formData.schema,
                  specification: e.target.value,
                })
              }
              maxLength={300}
              className="w-full h-12 resize-none"
              placeholder={t(
                'dataContract.createDataContract.dataContractSchemaLabel'
              )}
            />
          </div>

          {/* Service Level Objectives */}
          <div className="flex flex-col space-y-1">
            <label>
              {t(
                'dataContract.createDataContract.dataContractServiceLevelObjectivesLabel'
              )}
            </label>
            <TextInput
              value={formData.service_level_objectives.availability}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  availability: e.target.value,
                })
              }
              placeholder={t(
                'dataContract.createDataContract.availabilityLabel'
              )}
            />
          </div>

          {/* Quality Attributes */}
          <div className="flex flex-col space-y-1">
            <label>
              {t(
                'dataContract.createDataContract.dataContractQualityAttributesLabel'
              )}
            </label>
            <TextInput
              value={formData.quality_attributes.accuracy}
              onChange={(e) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  accuracy: e.target.value,
                })
              }
              placeholder={t('dataContract.createDataContract.accuracyLabel')}
            />
          </div>

          {/* Consumers */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.createDataContract.dataContractConsumersLabel')}
            </label>
            <MultiSelect
              value={formData.consumers}
              onValueChange={(values) => handleInputChange('consumers', values)}
              className={`mt-2 ${errors.consumers ? 'border border-red-600' : ''}`}
              placeholder={t(
                'dataContract.createDataContract.dataContractConsumersLabel'
              )}
            >
              {consumersList.map((consumer) => (
                <MultiSelectItem key={consumer} value={consumer}>
                  {consumer}
                </MultiSelectItem>
              ))}
            </MultiSelect>
            {errors.consumers && (
              <span className="text-red-500 text-sm">{errors.consumers}</span>
            )}
          </div>
        </div>
      </div>
    </Drawer>
  );
};
