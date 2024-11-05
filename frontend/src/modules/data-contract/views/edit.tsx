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
    schema: contractData?.schema || [],
    version: '',
    service_level_objectives: {
      availability: '',
      retention: '',
      latency: '',
      freshness: '',
      frequency: '',
      backup: '',
    },
    quality_attributes: { accuracy: '' },
    consumers: [] as string[],
    data_product: { id: '', name: '', description: '' },
  });
  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [newColumn, setNewColumn] = useState({
    columnName: '',
    dataType: 'STRING',
    constraints: '',
  });
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const statuses: string[] = ['Active', 'Inactive', 'Pending'];
  const consumersList: string[] = ['Consumer1', 'Consumer2', 'Consumer3'];
  const [newQualityAttributeKey, setNewQualityAttributeKey] = useState('');
  const [newQualityAttributeValue, setNewQualityAttributeValue] = useState('');

  // Load existing contract data
  useEffect(() => {
    if (contractData) {
      setFormData({
        name: contractData.name,
        owner_name: contractData.owner_name,
        description: contractData.description,
        status: contractData.status,
        terms_conditions: contractData.terms_conditions,
        schema: contractData.schema ? contractData.schema : [],
        version: contractData.version,
        service_level_objectives: contractData.service_level_objectives || {
          availability: '',
          retention: '',
          latency: '',
          freshness: '',
          frequency: '',
          backup: '',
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

  const handleAddSchemaField = () => {
    if (!newColumn.columnName) {
      setErrors((prevErrors: { [key: string]: string }) => ({
        ...prevErrors,
        columnName: `${t(
          'dataContract.editDataContract.schemaColumnNameLabel'
        )} ${t('dataContract.editDataContract.isRequired')}`,
      }));
      return;
    }

    if (editingIndex !== null) {
      // Update existing schema field
      const updatedSchema = [...formData.schema];
      updatedSchema[editingIndex] = { ...newColumn };
      setFormData((prevData) => ({
        ...prevData,
        schema: updatedSchema,
      }));
      setEditingIndex(null);
    } else {
      // Add new schema field
      setFormData((prevData) => ({
        ...prevData,
        schema: [...prevData.schema, { ...newColumn }],
      }));
    }

    setNewColumn({ columnName: '', dataType: 'STRING', constraints: '' });
    setErrors({});
  };

  const handleEditSchemaField = (index: number) => {
    setEditingIndex(index);
    setNewColumn(formData.schema[index]);
  };

  const handleDeleteSchemaField = (index: number) => {
    setFormData((prevData) => ({
      ...prevData,
      schema: prevData.schema.filter((_: any, i: number) => i !== index),
    }));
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
      width={450}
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
              {t('dataContract.editDataContract.dataContractNameLabel')}
            </label>
            <TextInput
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.name ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.editDataContract.dataContractNameLabel'
              )}
            />
            {errors.name && (
              <span className="text-red-500 text-sm">{errors.name}</span>
            )}
          </div>

          {/* Owner Name */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.editDataContract.dataContractOwnerLabel')}
            </label>
            <TextInput
              value={formData.owner_name}
              onChange={(e) => handleInputChange('owner_name', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.owner_name ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.editDataContract.dataContractOwnerLabel'
              )}
            />
            {errors.owner_name && (
              <span className="text-red-500 text-sm">{errors.owner_name}</span>
            )}
          </div>

          {/* Status */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.editDataContract.dataContractStatusLabel')}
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

          {/* Version */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.editDataContract.dataContractVersionLabel')}
            </label>
            <TextInput
              value={formData.version}
              onChange={(e) => handleInputChange('version', e.target.value)}
              type="text"
              className={`w-full h-12 ${
                errors.version ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.editDataContract.dataContractVersionLabel'
              )}
            />
            {errors.version && (
              <span className="text-red-500 text-sm">{errors.version}</span>
            )}
          </div>

          {/* Description */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.editDataContract.dataContractDescriptionLabel')}
            </label>
            <Textarea
              value={formData.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              maxLength={300}
              className={`w-full h-12 resize-none ${
                errors.description ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.editDataContract.dataContractDescriptionLabel'
              )}
            />
            {errors.description && (
              <span className="text-red-500 text-sm">{errors.description}</span>
            )}
          </div>
          {/* Terms & Conditions */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.editDataContract.dataContractTermsLabel')}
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
                'dataContract.editDataContract.dataContractTermsLabel'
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
            <label>{t('dataContract.editDataContract.schemaLabel')}</label>
            {/* Schema Fields */}
            <div className="mt-4 p-4 border border-gray-300 rounded-md shadow-md">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-xs">
                    <th className="p-1 border-b text-center">
                      {t('dataContract.editDataContract.schemaColumnNameLabel')}
                    </th>
                    <th className="p-1 border-b text-center">
                      {t('dataContract.editDataContract.schemaDataTypeLabel')}
                    </th>
                    <th className="p-1 border-b text-center">
                      {t(
                        'dataContract.editDataContract.schemaConstraintsLabel'
                      )}
                    </th>
                    <th className="p-1 border-b text-center">
                      {t('dataContract.editDataContract.actionsLabel')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.isArray(formData.schema) &&
                    formData.schema.map((field, index) => (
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
                        <td className="p-1 border-b text-center space-x-2">
                          <button
                            onClick={() => handleEditSchemaField(index)}
                            className="text-blue-500 hover:text-blue-700"
                          >
                            {t('dataContract.editDataContract.editButton')}
                          </button>
                          <button
                            onClick={() => handleDeleteSchemaField(index)}
                            className="text-red-500 hover:text-red-700"
                          >
                            {t('dataContract.editDataContract.deleteButton')}
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <div className="mt-4">
                {/* New Column Name */}
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  {t('dataContract.editDataContract.schemaColumnNameLabel')}
                </h3>
                <TextInput
                  value={newColumn.columnName}
                  onChange={(e) =>
                    setNewColumn({ ...newColumn, columnName: e.target.value })
                  }
                  className="mt-2"
                  placeholder={t(
                    'dataContract.editDataContract.schemaColumnNameLabel'
                  )}
                />
                {errors.columnName && (
                  <p className="text-red-500 text-sm">{errors.columnName}</p>
                )}
                {/* New Data Type */}
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  {t('dataContract.editDataContract.schemaDataTypeLabel')}
                </h3>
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
                {/* New Constraints */}
                <h3 className="block text-blueGray-600 text-xs font-bold mb-2">
                  {t('dataContract.editDataContract.schemaConstraintsLabel')}
                </h3>
                <TextInput
                  value={newColumn.constraints}
                  onChange={(e) =>
                    setNewColumn({ ...newColumn, constraints: e.target.value })
                  }
                  className="mt-2"
                  placeholder={t(
                    'dataContract.editDataContract.schemaConstraintsLabel'
                  )}
                />
              </div>
              <div className="mt-4">
                {editingIndex !== null ? (
                  <Button
                    onClick={handleAddSchemaField}
                    className="bg-blue-500 text-white"
                  >
                    {t('dataContract.editDataContract.editButton')}
                  </Button>
                ) : (
                  <Button
                    onClick={handleAddSchemaField}
                    className="bg-green-500 text-white"
                  >
                    {t('dataContract.editDataContract.addNewFieldButton')}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Service Level Objectives */}
          <div className="flex flex-col space-y-1">
            <label>
              {t(
                'dataContract.editDataContract.dataContractServiceLevelObjectivesLabel'
              )}
            </label>
            <div className="flex flex-col space-y-1">
              <label>
                {t('dataContract.editDataContract.availabilityLabel')}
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
                  'dataContract.editDataContract.availabilityLabel'
                )}
              />
              <label>{t('dataContract.editDataContract.retentionLabel')}</label>
              <TextInput
                value={formData.service_level_objectives.retention}
                onChange={(e) =>
                  handleInputChange('service_level_objectives', {
                    ...formData.service_level_objectives,
                    retention: e.target.value,
                  })
                }
                placeholder={t('dataContract.editDataContract.retentionLabel')}
              />
              <label>{t('dataContract.editDataContract.latencyLabel')}</label>
              <TextInput
                value={formData.service_level_objectives.latency}
                onChange={(e) =>
                  handleInputChange('service_level_objectives', {
                    ...formData.service_level_objectives,
                    latency: e.target.value,
                  })
                }
                placeholder={t('dataContract.editDataContract.latencyLabel')}
              />
              <label>{t('dataContract.editDataContract.freshnessLabel')}</label>
              <TextInput
                value={formData.service_level_objectives.freshness}
                onChange={(e) =>
                  handleInputChange('service_level_objectives', {
                    ...formData.service_level_objectives,
                    freshness: e.target.value,
                  })
                }
                placeholder={t('dataContract.editDataContract.freshnessLabel')}
              />
              <label>{t('dataContract.editDataContract.frequencyLabel')}</label>
              <TextInput
                value={formData.service_level_objectives.frequency}
                onChange={(e) =>
                  handleInputChange('service_level_objectives', {
                    ...formData.service_level_objectives,
                    frequency: e.target.value,
                  })
                }
                placeholder={t('dataContract.editDataContract.frequencyLabel')}
              />
              <label>{t('dataContract.editDataContract.backupLabel')}</label>
              <TextInput
                value={formData.service_level_objectives.backup}
                onChange={(e) =>
                  handleInputChange('service_level_objectives', {
                    ...formData.service_level_objectives,
                    backup: e.target.value,
                  })
                }
                placeholder={t('dataContract.editDataContract.backupLabel')}
              />
            </div>
          </div>

          {/* Quality Attributes */}
          <div className="flex flex-col space-y-1">
            <label>
              {t(
                'dataContract.editDataContract.dataContractQualityAttributesLabel'
              )}
            </label>

            {/* Render each quality attribute dynamically */}
            {Object.entries(formData.quality_attributes).map(
              ([key, value], index) => (
                <div key={index} className="flex flex-col space-y-1">
                  <label>
                    {t(`dataContract.editDataContract.${key}Label`, key)}
                  </label>
                  <TextInput
                    value={value}
                    onChange={(e) =>
                      handleInputChange('quality_attributes', {
                        ...formData.quality_attributes,
                        [key]: e.target.value,
                      })
                    }
                    placeholder={t(
                      `dataContract.editDataContract.${key}Label`,
                      key
                    )}
                  />
                </div>
              )
            )}

            {/* New Attribute Inputs */}
            <div className="flex flex-col space-y-1 mt-4">
              {/* New Quality Attribute Key */}
              <label>
                {t('dataContract.editDataContract.newAttributeKeyLabel')}
              </label>
              <TextInput
                value={newQualityAttributeKey}
                onChange={(e) => setNewQualityAttributeKey(e.target.value)}
                placeholder={t(
                  'dataContract.editDataContract.newAttributeKeyLabel'
                )}
              />

              {/* New Quality Attribute Value */}
              <label>
                {t('dataContract.editDataContract.newAttributeValueLabel')}
              </label>
              <TextInput
                value={newQualityAttributeValue}
                onChange={(e) => setNewQualityAttributeValue(e.target.value)}
                placeholder={t(
                  'dataContract.editDataContract.newAttributeValueLabel'
                )}
              />
            </div>

            {/* Button to Add New Quality Attribute */}
            <Button
              className="bg-blue-500 text-white mt-4"
              onClick={() => {
                // Prevent adding an empty key or duplicate key
                if (
                  newQualityAttributeKey.trim() === '' ||
                  formData.quality_attributes.hasOwnProperty(
                    newQualityAttributeKey
                  )
                ) {
                  toast.error(
                    t('dataContract.editDataContract.attributeError')
                  );
                  return;
                }

                // Add the new attribute to formData
                setFormData((prevData) => ({
                  ...prevData,
                  quality_attributes: {
                    ...prevData.quality_attributes,
                    [newQualityAttributeKey]: newQualityAttributeValue,
                  },
                }));

                // Clear inputs after adding the new attribute
                setNewQualityAttributeKey('');
                setNewQualityAttributeValue('');
              }}
            >
              {t('dataContract.editDataContract.addNewAttributeButton')}
            </Button>
          </div>

          {/* Consumers */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.editDataContract.dataContractConsumersLabel')}
            </label>
            <MultiSelect
              value={formData.consumers}
              onValueChange={(values) => handleInputChange('consumers', values)}
              className={`mt-2 ${
                errors.consumers ? 'border border-red-600' : ''
              }`}
              placeholder={t(
                'dataContract.editDataContract.dataContractConsumersLabel'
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
