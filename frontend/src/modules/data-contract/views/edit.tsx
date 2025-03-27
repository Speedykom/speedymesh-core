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

const STATUS_OPTIONS: string[] = ['Draft', 'Active', 'Deprecated'];
const DATA_OBJECT_TYPES: string[] = ['Table'];
const LOGICAL_TYPES: string[] = [
  'STRING',
  'INTEGER',
  'DOUBLE',
  'TIMESTAMP',
  'DATETIME',
  'BOOLEAN',
];
const AVAILABLE_CONSTRAINTS: string[] = ['PRIMARY KEY', 'REQUIRED', 'UNIQUE'];
const isValidObjectOrPropertyName = (name: string): boolean => {
  // Data Object Names (e.g., Table names) can only contain alphanumeric characters and underscores, cannot start with a number, and no special characters or spaces.
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
};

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
    description: {
      purpose: '',
      limitations: '',
      usage: '',
    },
    status: '',
    schema: {
      name: '',
      physicalType: '',
      properties: [] as {
        name: string;
        logicalType: string;
        constraints: string[];
      }[],
    },
  });

  const [newProperty, setNewProperty] = useState({
    name: '',
    logicalType: '',
    constraints: [] as string[],
  });

  const [editingPropertyIndex, setEditingPropertyIndex] = useState<
    number | null
  >(null);

  const handleEditProperty = (index: number) => {
    setEditingPropertyIndex(index);
    setNewProperty(formData.schema.properties[index]);
  };

  const handleDeleteProperty = (index: number) => {
    setFormData((prevData) => ({
      ...prevData,
      schema: {
        ...prevData.schema,
        properties: prevData.schema.properties.filter((_, i) => i !== index),
      },
    }));
  };

  const handleSaveProperty = () => {
    if (!newProperty.name || !newProperty.logicalType) {
      toast.error(t('dataContract.editDataContract.propertyValidationError'));
      return;
    }

    const updatedProperties = [...formData.schema.properties];
    if (editingPropertyIndex !== null) {
      updatedProperties[editingPropertyIndex] = { ...newProperty };
    } else {
      updatedProperties.push({ ...newProperty });
    }

    setFormData((prevData) => ({
      ...prevData,
      schema: {
        ...prevData.schema,
        properties: updatedProperties,
      },
    }));

    setNewProperty({ name: '', logicalType: '', constraints: [] });
    setEditingPropertyIndex(null);
  };

  const handleAddProperty = () => {
    setFormData((prevData) => ({
      ...prevData,
      schema: {
        ...prevData.schema,
        properties: [...prevData.schema.properties, { ...newProperty }],
      },
    }));

    setNewProperty({ name: '', logicalType: '', constraints: [] });
  };

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
  };

  const handleDescriptionChange = (
    key: keyof typeof formData.description,
    value: string
  ) => {
    setFormData((prevData) => ({
      ...prevData,
      description: {
        ...prevData.description,
        [key]: value,
      },
    }));
  };

  const transformConstraints = (properties: any[]) => {
    return properties.map((property) => {
      const constraintsObject = property.constraints.reduce(
        (acc: { [key: string]: boolean }, constraint: string) => {
          const formattedConstraint = constraint
            .toLowerCase()
            .replace(/\s+(\w)/g, (_: any, letter: any) => letter.toUpperCase()) // Convert spaces to camelCase
            .replace(/\s+/g, '');

          acc[formattedConstraint] = true;
          return acc;
        },
        {} as { [key: string]: boolean }
      );

      return {
        ...property,
        ...constraintsObject,
        constraints: undefined, // Remove the constraints array
      };
    });
  };

  const isFormValid = () => {
    return (
      formData.name &&
      (formData.description.purpose ||
        formData.description.limitations ||
        formData.description.usage) &&
      formData.status &&
      formData.schema.name &&
      isValidObjectOrPropertyName(formData.schema.name) &&
      formData.schema.physicalType &&
      formData.schema.properties.length > 0
    );
  };

  const isPropertyValid = (): boolean => {
    return (
      isValidObjectOrPropertyName(newProperty.name) &&
      newProperty.name.trim() !== '' &&
      newProperty.logicalType !== ''
    );
  };

  const handleSave = async () => {
    if (!isFormValid()) {
      toast.error(t('dataContract.editDataContract.validationError'));
      return;
    }

    try {
      const transformedFormData = {
        ...formData,
        schema: {
          ...formData.schema,
          properties: transformConstraints(formData.schema.properties),
        },
      };

      await updateDataContract({
        id: id as string,
        body: transformedFormData,
      }).unwrap();
      toast.success(t('dataContract.editDataContract.successMessage'));
      closePanel();
    } catch (err) {
      toast.error(t('dataContract.editDataContract.errorMessage'));
    }
  };

  // Load existing contract data
  useEffect(() => {
    if (contractData) {
      setFormData({
        name: contractData.name,
        description: {
          purpose: contractData.description?.purpose || '',
          limitations: contractData.description?.limitations || '',
          usage: contractData.description?.usage || '',
        },
        status: contractData.status,
        schema: contractData.schema
          ? {
              name: contractData.schema.name || '',
              physicalType: contractData.schema.physicalType || '',
              properties:
                contractData.schema.properties?.map((property) => ({
                  name: property.name,
                  logicalType: property.logicalType,
                  constraints: Object.keys(property)
                    .filter((k) => k !== 'name' && k !== 'logicalType')
                    .map((constraint) => {
                      // Transform camelCase to uppercase with spaces
                      return constraint
                        .replace(/([A-Z])/g, ' $1')
                        .toUpperCase()
                        .trim(); //
                    }),
                })) || [],
            }
          : {
              name: '',
              physicalType: '',
              properties: [],
            },
      });
    }
  }, [contractData]);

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
            className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
            onClick={closePanel}
          >
            {t('dataContract.editDataContract.cancelButton')}
          </Button>
          <Button
            className="bg-primary border-0 mt-4"
            disabled={!isFormValid()}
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
          <div className="flex flex-col space-y-2">
            <label className="text-sm font-medium text-gray-700">
              {t('dataContract.addDataContract.dataContractNameLabel')}{' '}
              <span className="text-red-500">
                {t('dataContract.starIndicator')}
              </span>
            </label>
            <TextInput
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              type="text"
              className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary bg-gray-100 cursor-not-allowed"
              placeholder={t(
                'dataContract.addDataContract.dataContractNameLabel'
              )}
              readOnly
            />
          </div>

          {/* Description Group */}
          <div className="flex flex-col space-y-4">
            <label className="text-sm font-medium text-gray-700">
              {t('dataContract.addDataContract.dataContractDescriptionLabel')}{' '}
              <span className="text-red-500">
                {t('dataContract.starIndicator')}
              </span>
            </label>

            <div className="p-6 border border-gray-200 rounded-lg shadow-sm bg-white space-y-6">
              {/* Purpose */}
              <div className="flex flex-col space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  {t('dataContract.addDataContract.descriptionPurposeLabel')}
                </label>
                <Textarea
                  value={formData.description.purpose}
                  onChange={(e) =>
                    handleDescriptionChange('purpose', e.target.value)
                  }
                  maxLength={300}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary resize-none"
                  placeholder={t(
                    'dataContract.addDataContract.descriptionPurposePlaceholder'
                  )}
                />
              </div>

              {/* Limitations */}
              <div className="flex flex-col space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  {t(
                    'dataContract.addDataContract.descriptionLimitationsLabel'
                  )}
                </label>
                <Textarea
                  value={formData.description.limitations}
                  onChange={(e) =>
                    handleDescriptionChange('limitations', e.target.value)
                  }
                  maxLength={300}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary resize-none"
                  placeholder={t(
                    'dataContract.addDataContract.descriptionLimitationsPlaceholder'
                  )}
                />
              </div>

              {/* Usage */}
              <div className="flex flex-col space-y-2">
                <label className="text-sm font-medium text-gray-700">
                  {t('dataContract.addDataContract.descriptionUsageLabel')}
                </label>
                <Textarea
                  value={formData.description.usage}
                  onChange={(e) =>
                    handleDescriptionChange('usage', e.target.value)
                  }
                  maxLength={300}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary resize-none"
                  placeholder={t(
                    'dataContract.addDataContract.descriptionUsagePlaceholder'
                  )}
                />
              </div>
            </div>
          </div>

          {/* Status */}
          <div className="flex flex-col space-y-2">
            <label className="text-sm font-medium text-gray-700">
              {t('dataContract.addDataContract.dataContractStatusLabel')}{' '}
              <span className="text-red-500">
                {t('dataContract.starIndicator')}
              </span>
            </label>
            <Select
              value={formData.status}
              onValueChange={(value) => handleInputChange('status', value)}
              className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
            >
              {STATUS_OPTIONS.map((status) => (
                <SelectItem key={status} value={status.toLowerCase()}>
                  {status}
                </SelectItem>
              ))}
            </Select>
          </div>

          {/* Schema */}
          {/* Schema */}
          <div className="flex flex-col space-y-4">
            <label className="text-sm font-medium text-gray-700">
              {t('dataContract.addDataContract.schemaLabel')}{' '}
              <span className="text-red-500">
                {t('dataContract.starIndicator')}
              </span>
            </label>

            <div className="p-6 border border-gray-200 rounded-lg shadow-sm bg-white">
              {/* Data Object Name */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('dataContract.addDataContract.ObjectNameLabel')}
                </label>
                <TextInput
                  value={formData.schema.name}
                  onChange={(e) =>
                    handleInputChange('schema', {
                      ...formData.schema,
                      name: e.target.value,
                    })
                  }
                  type="text"
                  className={`w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary ${
                    formData.schema.name &&
                    !isValidObjectOrPropertyName(formData.schema.name)
                      ? 'border-red-500'
                      : ''
                  }`}
                  placeholder={t(
                    'dataContract.addDataContract.objectNamePlaceholder'
                  )}
                />
                {formData.schema.name &&
                  !isValidObjectOrPropertyName(formData.schema.name) && (
                    <p className="mt-1 text-sm text-red-600">
                      {t('dataContract.addDataContract.invalidTableNameError')}
                    </p>
                  )}
              </div>

              {/* Data Object Physical Type */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('dataContract.addDataContract.physicalTypeLabel')}
                </label>
                <Select
                  value={formData.schema.physicalType}
                  onValueChange={(value) =>
                    handleInputChange('schema', {
                      ...formData.schema,
                      physicalType: value,
                    })
                  }
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
                >
                  {DATA_OBJECT_TYPES.map((type) => (
                    <SelectItem key={type} value={type.toLowerCase()}>
                      {type}
                    </SelectItem>
                  ))}
                </Select>
              </div>

              {/* Properties Table */}
              <div className="mb-6">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('dataContract.addDataContract.propertiesLabel')}
                </label>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-gray-50">
                      <th className="p-2 border border-gray-200 text-sm font-medium text-gray-600 text-center">
                        {t('dataContract.addDataContract.propertyNameLabel')}
                      </th>
                      <th className="p-2 border border-gray-200 text-sm font-medium text-gray-600 text-center">
                        {t(
                          'dataContract.addDataContract.propertyLogicalTypeLabel'
                        )}
                      </th>
                      <th className="p-2 border border-gray-200 text-sm font-medium text-gray-600 text-center">
                        {t(
                          'dataContract.addDataContract.propertyConstraintsLabel'
                        )}
                      </th>
                      <th className="p-2 border border-gray-200 text-sm font-medium text-gray-600 text-center">
                        {t('dataContract.editDataContract.actionsLabel')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {formData.schema.properties.map((property, index) => (
                      <tr
                        key={index}
                        className="hover:bg-gray-50 transition-colors"
                      >
                        <td className="p-2 border border-gray-200 text-sm text-gray-700 text-center">
                          {property.name}
                        </td>
                        <td className="p-2 border border-gray-200 text-sm text-gray-700 text-center">
                          {property.logicalType}
                        </td>
                        <td className="p-2 border border-gray-200 text-sm text-gray-700 text-center">
                          {property.constraints?.join(', ')}
                        </td>
                        <td className="p-2 border border-gray-200 text-sm text-gray-700 text-center space-x-2">
                          <button
                            onClick={() => handleEditProperty(index)}
                            className="text-blue-500 hover:text-blue-700"
                          >
                            {t('dataContract.editDataContract.editButton')}
                          </button>
                          <button
                            onClick={() => handleDeleteProperty(index)}
                            className="text-red-500 hover:text-red-700"
                          >
                            {t('dataContract.editDataContract.deleteButton')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Add/Edit Property Form */}
              <div className="space-y-4">
                <TextInput
                  value={newProperty.name}
                  onChange={(e) =>
                    setNewProperty({ ...newProperty, name: e.target.value })
                  }
                  className={`w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary ${
                    newProperty.name &&
                    !isValidObjectOrPropertyName(newProperty.name)
                      ? 'border-red-500'
                      : ''
                  }`}
                  placeholder={t(
                    'dataContract.addDataContract.propertyNameLabel'
                  )}
                />
                {newProperty.name &&
                  !isValidObjectOrPropertyName(newProperty.name) && (
                    <p className="mt-1 text-sm text-red-600">
                      {t(
                        'dataContract.addDataContract.invalidPropertyNameError'
                      )}
                    </p>
                  )}
                <Select
                  value={newProperty.logicalType}
                  onValueChange={(value) =>
                    setNewProperty({ ...newProperty, logicalType: value })
                  }
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
                >
                  {LOGICAL_TYPES.map((type) => (
                    <SelectItem key={type} value={type.toLowerCase()}>
                      {type}
                    </SelectItem>
                  ))}
                </Select>
                <MultiSelect
                  value={newProperty.constraints}
                  onValueChange={(values: any) => {
                    setNewProperty({
                      ...newProperty,
                      constraints: values,
                    });
                  }}
                  className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
                >
                  {AVAILABLE_CONSTRAINTS.map((constraint) => (
                    <MultiSelectItem key={constraint} value={constraint}>
                      {constraint}
                    </MultiSelectItem>
                  ))}
                </MultiSelect>
              </div>

              {/* Add/Edit Property Button */}
              <Button
                className="w-full mt-4 bg-primary hover:bg-primary-dark text-white font-medium py-2 rounded-md transition-colors"
                onClick={
                  editingPropertyIndex !== null
                    ? handleSaveProperty
                    : handleAddProperty
                }
                disabled={!isPropertyValid()}
              >
                {editingPropertyIndex !== null
                  ? t('dataContract.editDataContract.savePropertyButton')
                  : t('dataContract.editDataContract.addNewPropertyButton')}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Drawer>
  );
};
