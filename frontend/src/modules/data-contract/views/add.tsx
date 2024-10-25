import React, { useState } from 'react';
import Drawer from '@/common/components/common/Drawer';
import { Button, Textarea, TextInput, Select, SelectItem } from '@tremor/react';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useCreateDataContractMutation } from '@/modules/data-contract/data-contract';
import { useListDataProductsQuery } from '@modules/data-product/data-product';
import { DataProduct } from '@modules/data-product/interface';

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

  const [createDataContract] = useCreateDataContractMutation();

  const { data: dataProducts, isLoading, isError } = useListDataProductsQuery();

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    status: '',
    terms_conditions: '',
    schema: [] as {
      columnName: string;
      dataType: string;
      constraints: string;
    }[],
    service_level_objectives: {
      availability: '',
      retention: '',
      latency: '',
      freshness: '',
      frequency: '',
      backup: '',
    },
    quality_attributes: {
      accuracy: '',
      timeliness: '',
      completeness: '',
      consistency: '',
      validity: '',
    },
    data_product: { id: '', name: '', description: '' },
  });

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [newColumn, setNewColumn] = useState({
    columnName: '',
    dataType: 'STRING',
    constraints: '',
  });

  const statuses: string[] = ['Active', 'Inactive', 'Pending'];

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
  };

  const handleSave = async () => {
    if (!formData.name) {
      toast.error(t('dataContract.addDataContract.validationError'));
      return;
    }

    try {
      await createDataContract(formData).unwrap();
      toast.success(t('dataContract.addDataContract.successMessage'));
      closePanel();
    } catch (err) {
      toast.error(t('dataContract.addDataContract.errorMessage'));
    }
  };

  const handleAddSchemaField = () => {
    if (!newColumn.columnName) {
      setErrors((prevErrors: { [key: string]: string }) => ({
        ...prevErrors,
        columnName: `${t(
          'dataContract.addDataContract.schemaColumnNameLabel'
        )} ${t('dataContract.addDataContract.isRequired')}`,
      }));
      return;
    }

    setFormData((prevData) => ({
      ...prevData,
      schema: [...prevData.schema, { ...newColumn }],
    }));

    setNewColumn({ columnName: '', dataType: 'STRING', constraints: '' });
    setErrors({});
  };

  return (
    <Drawer
      title={t('dataContract.addDataContract.drawerTitle')}
      isOpen={panelState}
      onClose={closePanel}
      placement="right"
      width={450}
      footer={
        <div className="space-x-2 p-2">
          <Button
            className="bg-slate-400 hover:bg-slate-600 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
            onClick={closePanel}
          >
            {t('dataContract.addDataContract.cancelButton')}
          </Button>
          <Button
            className="bg-green-500 hover:bg-green-800 border-0 text-white py-2 px-4 rounded-md disabled:opacity-50"
            onClick={handleSubmit(handleSave)}
          >
            {t('dataContract.addDataContract.saveButton')}
          </Button>
        </div>
      }
    >
      <div className="w-96 px-3">
        <div className="flex flex-col space-y-5">
          {/* Name */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.addDataContract.dataContractNameLabel')}
            </label>
            <TextInput
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.name ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.addDataContract.dataContractNameLabel'
              )}
            />
            {errors.name && (
              <span className="text-red-500 text-sm">{errors.name}</span>
            )}
          </div>

          {/* Description */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.addDataContract.dataContractDescriptionLabel')}
            </label>
            <Textarea
              value={formData.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              maxLength={300}
              className={`w-full h-12 resize-none ${
                errors.description ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.addDataContract.dataContractDescriptionLabel'
              )}
            />
            {errors.description && (
              <span className="text-red-500 text-sm">{errors.description}</span>
            )}
          </div>

          {/* Data Product (Dropdown) */}
          <div className="flex flex-col space-y-1">
            <label>{t('dataContract.addDataContract.dataProductLabel')}</label>
            <Select
              value={formData.data_product.id}
              onValueChange={(value) => {
                const selectedProduct = dataProducts?.find(
                  (p: DataProduct) => p.id === value
                );
                if (selectedProduct) {
                  handleInputChange('data_product', selectedProduct);
                }
              }}
              className="w-full"
            >
              {isLoading ? (
                <SelectItem value="loading">Loading...</SelectItem>
              ) : isError ? (
                <SelectItem value="error">
                  Error fetching data products
                </SelectItem>
              ) : dataProducts?.length > 0 ? (
                dataProducts.map((product: DataProduct) => (
                  <SelectItem key={product.id} value={product.id}>
                    {product.name}
                  </SelectItem>
                ))
              ) : (
                <SelectItem value="no-data">No data products found</SelectItem>
              )}
            </Select>
          </div>

          {/* Status */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.addDataContract.dataContractStatusLabel')}
            </label>
            <Select
              value={formData.status}
              onValueChange={(value) => handleInputChange('status', value)}
              className={`w-full ${
                errors.status ? 'border border-red-600' : ''
              }`}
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

          {/* Schema */}
          <div className="flex flex-col space-y-1">
            <label>{t('dataContract.addDataContract.schemaLabel')}</label>
            <div className="mt-4 p-4 border border-gray-300 rounded-md shadow-md">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-xs">
                    <th className="p-1 border-b text-center">
                      {t('dataContract.addDataContract.schemaColumnNameLabel')}
                    </th>
                    <th className="p-1 border-b text-center">
                      {t('dataContract.addDataContract.schemaDataTypeLabel')}
                    </th>
                    <th className="p-1 border-b text-center">
                      {t('dataContract.addDataContract.schemaConstraintsLabel')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {formData.schema.map((field, index) => (
                    <tr key={index} className="text-sm">
                      <td className="p-1 border-b text-center">
                        {field.columnName}
                      </td>
                      <td className="p-1 border-b text-center">
                        {field.dataType}
                      </td>
                      <td className="p-1 border-b text-center">
                        {field.constraints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4">
                <TextInput
                  value={newColumn.columnName}
                  onChange={(e) =>
                    setNewColumn({ ...newColumn, columnName: e.target.value })
                  }
                  className="mt-2"
                  placeholder={t(
                    'dataContract.addDataContract.schemaColumnNameLabel'
                  )}
                />
                <Select
                  value={newColumn.dataType}
                  onValueChange={(value) =>
                    setNewColumn({ ...newColumn, dataType: value })
                  }
                  className="mt-2"
                >
                  <SelectItem value="STRING">{t('STRING')}</SelectItem>
                  <SelectItem value="INTEGER">{t('INTEGER')}</SelectItem>
                  <SelectItem value="TIMESTAMP">{t('TIMESTAMP')}</SelectItem>
                </Select>
                <TextInput
                  value={newColumn.constraints}
                  onChange={(e) =>
                    setNewColumn({ ...newColumn, constraints: e.target.value })
                  }
                  className="mt-2"
                  placeholder={t(
                    'dataContract.addDataContract.schemaConstraintsLabel'
                  )}
                />
              </div>
              <Button
                onClick={handleAddSchemaField}
                className="bg-green-500 text-white mt-4"
              >
                {t('dataContract.addDataContract.addNewFieldButton')}
              </Button>
            </div>
          </div>

          {/* Terms & Conditions */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.addDataContract.dataContractTermsLabel')}
            </label>
            <Textarea
              value={formData.terms_conditions}
              onChange={(e) =>
                handleInputChange('terms_conditions', e.target.value)
              }
              maxLength={300}
              className={`w-full h-12 resize-none ${
                errors.terms_conditions ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.addDataContract.dataContractTermsLabel'
              )}
            />
            {errors.terms_conditions && (
              <span className="text-red-500 text-sm">
                {errors.terms_conditions}
              </span>
            )}
          </div>

          {/* Service Level Objectives */}
          <div className="flex flex-col space-y-1">
            <label>{t('dataContract.addDataContract.sloLabel')}</label>

            <label>{t('dataContract.addDataContract.availabilityLabel')}</label>
            <TextInput
              value={formData.service_level_objectives.availability}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  availability: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.availabilityLabel')}
            />

            <label>{t('dataContract.addDataContract.retentionLabel')}</label>
            <TextInput
              value={formData.service_level_objectives.retention}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  retention: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.retentionLabel')}
            />

            <label>{t('dataContract.addDataContract.latencyLabel')}</label>
            <TextInput
              value={formData.service_level_objectives.latency}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  latency: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.latencyLabel')}
            />

            <label>{t('dataContract.addDataContract.freshnessLabel')}</label>
            <TextInput
              value={formData.service_level_objectives.freshness}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  freshness: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.freshnessLabel')}
            />

            <label>{t('dataContract.addDataContract.frequencyLabel')}</label>
            <TextInput
              value={formData.service_level_objectives.frequency}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  frequency: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.frequencyLabel')}
            />

            <label>{t('dataContract.addDataContract.backupLabel')}</label>
            <TextInput
              value={formData.service_level_objectives.backup}
              onChange={(e) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  backup: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.backupLabel')}
            />
          </div>

          {/* Quality Attributes */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.addDataContract.qualityAttributesLabel')}
            </label>

            <label>{t('dataContract.addDataContract.accuracyLabel')}</label>
            <TextInput
              value={formData.quality_attributes.accuracy}
              onChange={(e) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  accuracy: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.accuracyLabel')}
            />

            <label>{t('dataContract.addDataContract.timelinessLabel')}</label>
            <TextInput
              value={formData.quality_attributes.timeliness}
              onChange={(e) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  timeliness: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.timelinessLabel')}
            />

            <label>{t('dataContract.addDataContract.completenessLabel')}</label>
            <TextInput
              value={formData.quality_attributes.completeness}
              onChange={(e) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  completeness: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.completenessLabel')}
            />

            <label>{t('dataContract.addDataContract.consistencyLabel')}</label>
            <TextInput
              value={formData.quality_attributes.consistency}
              onChange={(e) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  consistency: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.consistencyLabel')}
            />

            <label>{t('dataContract.addDataContract.validityLabel')}</label>
            <TextInput
              value={formData.quality_attributes.validity}
              onChange={(e) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  validity: e.target.value,
                })
              }
              placeholder={t('dataContract.addDataContract.validityLabel')}
            />
          </div>
        </div>
      </div>
    </Drawer>
  );
};
