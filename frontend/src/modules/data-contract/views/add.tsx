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
            className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
            onClick={closePanel}
          >
            {t('dataContract.addDataContract.cancelButton')}
          </Button>
          <Button
            className="bg-primary border-0 mt-4"
            disabled={
              !formData.name ||
              !formData.description ||
              !formData.status ||
              !formData.terms_conditions ||
              !formData.schema ||
              !formData.service_level_objectives ||
              !formData.quality_attributes
            }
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
                className="bg-primary border-0 mt-4"
                onClick={handleAddSchemaField}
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

            {/* Availability */}
            <label>{t('dataContract.addDataContract.availabilityLabel')}</label>
            <Select
              value={formData.service_level_objectives.availability}
              onValueChange={(value) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  availability: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="99.9%">
                {t('dataContract.addDataContract.availability99_9')}
              </SelectItem>
              <SelectItem value="99.99%">
                {t('dataContract.addDataContract.availability99_99')}
              </SelectItem>
              <SelectItem value="99.999%">
                {t('dataContract.addDataContract.availability99_999')}
              </SelectItem>
            </Select>

            {/* Retention */}
            <label>{t('dataContract.addDataContract.retentionLabel')}</label>
            <Select
              value={formData.service_level_objectives.retention}
              onValueChange={(value) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  retention: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="7 Days">
                {t('dataContract.addDataContract.retention7Days')}
              </SelectItem>
              <SelectItem value="30 Days">
                {t('dataContract.addDataContract.retention30Days')}
              </SelectItem>
              <SelectItem value="1 Year">
                {t('dataContract.addDataContract.retention1Year')}
              </SelectItem>
              <SelectItem value="3 Years">
                {t('dataContract.addDataContract.retention3Years')}
              </SelectItem>
            </Select>

            {/* Latency */}
            <label>{t('dataContract.addDataContract.latencyLabel')}</label>
            <Select
              value={formData.service_level_objectives.latency}
              onValueChange={(value) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  latency: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="Real-Time">
                {t('dataContract.addDataContract.latencyRealTime')}
              </SelectItem>
              <SelectItem value="1 Day">
                {t('dataContract.addDataContract.latency1Day')}
              </SelectItem>
              <SelectItem value="3 Days">
                {t('dataContract.addDataContract.latency3Days')}
              </SelectItem>
            </Select>

            {/* Freshness */}
            <label>{t('dataContract.addDataContract.freshnessLabel')}</label>
            <Select
              value={formData.service_level_objectives.freshness}
              onValueChange={(value) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  freshness: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="Real-Time">
                {t('dataContract.addDataContract.freshnessRealTime')}
              </SelectItem>
              <SelectItem value="Daily">
                {t('dataContract.addDataContract.freshnessDaily')}
              </SelectItem>
              <SelectItem value="Weekly">
                {t('dataContract.addDataContract.freshnessWeekly')}
              </SelectItem>
            </Select>

            {/* Frequency */}
            <label>{t('dataContract.addDataContract.frequencyLabel')}</label>
            <Select
              value={formData.service_level_objectives.frequency}
              onValueChange={(value) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  frequency: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="Daily">
                {t('dataContract.addDataContract.frequencyDaily')}
              </SelectItem>
              <SelectItem value="Weekly">
                {t('dataContract.addDataContract.frequencyWeekly')}
              </SelectItem>
              <SelectItem value="Monthly">
                {t('dataContract.addDataContract.frequencyMonthly')}
              </SelectItem>
            </Select>

            {/* Backup */}
            <label>{t('dataContract.addDataContract.backupLabel')}</label>
            <Select
              value={formData.service_level_objectives.backup}
              onValueChange={(value) =>
                handleInputChange('service_level_objectives', {
                  ...formData.service_level_objectives,
                  backup: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="Daily">
                {t('dataContract.addDataContract.backupDaily')}
              </SelectItem>
              <SelectItem value="Weekly">
                {t('dataContract.addDataContract.backupWeekly')}
              </SelectItem>
              <SelectItem value="Monthly">
                {t('dataContract.addDataContract.backupMonthly')}
              </SelectItem>
            </Select>
          </div>

          {/* Quality Attributes */}
          <div className="flex flex-col space-y-1">
            <label>
              {t('dataContract.addDataContract.qualityAttributesLabel')}
            </label>

            {/* Accuracy */}
            <label>{t('dataContract.addDataContract.accuracyLabel')}</label>
            <Select
              value={formData.quality_attributes.accuracy}
              onValueChange={(value) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  accuracy: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="High">
                {t('dataContract.addDataContract.accuracyHigh')}
              </SelectItem>
              <SelectItem value="Medium">
                {t('dataContract.addDataContract.accuracyMedium')}
              </SelectItem>
              <SelectItem value="Low">
                {t('dataContract.addDataContract.accuracyLow')}
              </SelectItem>
            </Select>

            {/* Timeliness */}
            <label>{t('dataContract.addDataContract.timelinessLabel')}</label>
            <Select
              value={formData.quality_attributes.timeliness}
              onValueChange={(value) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  timeliness: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="Real-Time">
                {t('dataContract.addDataContract.timelinessRealTime')}
              </SelectItem>
              <SelectItem value="Near-Real-Time">
                {t('dataContract.addDataContract.timelinessNearRealTime')}
              </SelectItem>
              <SelectItem value="Batch">
                {t('dataContract.addDataContract.timelinessBatch')}
              </SelectItem>
            </Select>

            {/* Completeness */}
            <label>{t('dataContract.addDataContract.completenessLabel')}</label>
            <Select
              value={formData.quality_attributes.completeness}
              onValueChange={(value) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  completeness: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="100%">
                {t('dataContract.addDataContract.completeness100')}
              </SelectItem>
              <SelectItem value="99%">
                {t('dataContract.addDataContract.completeness99')}
              </SelectItem>
              <SelectItem value="95%">
                {t('dataContract.addDataContract.completeness95')}
              </SelectItem>
            </Select>

            {/* Consistency */}
            <label>{t('dataContract.addDataContract.consistencyLabel')}</label>
            <Select
              value={formData.quality_attributes.consistency}
              onValueChange={(value) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  consistency: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="High">
                {t('dataContract.addDataContract.consistencyHigh')}
              </SelectItem>
              <SelectItem value="Medium">
                {t('dataContract.addDataContract.consistencyMedium')}
              </SelectItem>
              <SelectItem value="Low">
                {t('dataContract.addDataContract.consistencyLow')}
              </SelectItem>
            </Select>

            {/* Validity */}
            <label>{t('dataContract.addDataContract.validityLabel')}</label>
            <Select
              value={formData.quality_attributes.validity}
              onValueChange={(value) =>
                handleInputChange('quality_attributes', {
                  ...formData.quality_attributes,
                  validity: value,
                })
              }
              className="w-full"
            >
              <SelectItem value="Valid">
                {t('dataContract.addDataContract.validityValid')}
              </SelectItem>
              <SelectItem value="Invalid">
                {t('dataContract.addDataContract.validityInvalid')}
              </SelectItem>
              <SelectItem value="Unknown">
                {t('dataContract.addDataContract.validityUnknown')}
              </SelectItem>
            </Select>
          </div>
        </div>
      </div>
    </Drawer>
  );
};
