import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import {
  useGetDataContractQuery,
  useUpdateDataContractMutation,
} from '@/modules/data-contract/data-contract';
import {
  isValidObjectOrPropertyName,
  validateDummyData,
} from '@/common/utils/formValidators';
import {
  X,
  Plus,
  Minus,
  Edit3,
  Trash2,
  Check,
  Shield,
  Database,
  Tag,
  AlertCircle,
  CheckCircle,
  Loader2,
  FileText,
  Info,
} from 'lucide-react';
import { YamlSchema } from '../interface';

import {
  Button,
  Table,
  TableHead,
  TableRow,
  TableHeaderCell,
  TableBody,
  TableCell,
} from '@tremor/react';
import { motion } from 'framer-motion';
import {
  ConstraintValueType,
  QualityCheck,
  YamlProperty,
  YamlQualityCheck,
} from '../interface';

const STATUS_OPTIONS: string[] = ['Draft', 'Active', 'Deprecated'];
const DATA_OBJECT_TYPES: string[] = ['Table'];
const LOGICAL_TYPES: string[] = [
  'STRING',
  'INTEGER',
  'BIGINT',
  'DOUBLE',
  'TIMESTAMP',
  'DATETIME',
  'BOOLEAN',
];
const AVAILABLE_CONSTRAINTS: string[] = ['PRIMARY KEY', 'REQUIRED', 'UNIQUE'];
const QUALITY_CHECK_LEVELS = ['Object', 'Property'];
const QUALITY_CHECK_TYPES = [
  { value: 'SQL', label: 'SQL', icon: Shield, color: 'bg-yellow-500' },
];
const QUALITY_CHECK_OPERATORS = [
  'mustBe',
  'mustNotBe',
  'mustBeGreaterThan',
  'mustBeGreaterOrEqualTo',
  'mustBeLessThan',
  'mustBeLessOrEqualTo',
  'mustBeBetween',
  'mustNotBeBetween',
];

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
        quality?: QualityCheck[];
      }[],
      example: [] as Record<string, any>[],
      quality: [] as QualityCheck[],
    },
  });

  const [dummyRows, setDummyRows] = useState<Record<string, any>[]>([{}]);
  const [dummyDataErrors, setDummyDataErrors] = useState<string[]>([]);
  const [newProperty, setNewProperty] = useState({
    name: '',
    logicalType: '',
    constraints: [] as string[],
  });
  const [editingPropertyIndex, setEditingPropertyIndex] = useState<
    number | null
  >(null);

  const [newQualityCheck, setNewQualityCheck] = useState<{
    name: string;
    level: string;
    property?: string;
    type: string;
    query: string;
    constraints: { operator: string; value: ConstraintValueType }[];
  }>({
    name: '',
    level: '',
    property: '',
    type: 'SQL',
    query: '',
    constraints: [],
  });
  const [newConstraint, setNewConstraint] = useState<{
    operator: string;
    value: string;
    valueMin: string;
    valueMax: string;
  }>({
    operator: '',
    value: '',
    valueMin: '',
    valueMax: '',
  });

  const handleAddQualityCheck = () => {
    const qualityCheck: QualityCheck = {
      name: newQualityCheck.name,
      level: newQualityCheck.level,
      ...(newQualityCheck.level === 'Property' && {
        property: newQualityCheck.property,
      }),
      type: newQualityCheck.type,
      query: newQualityCheck.query,
      ...(newQualityCheck.constraints.length > 0 && {
        constraints: newQualityCheck.constraints.map((c) => {
          if (
            c.operator === 'mustBeBetween' ||
            c.operator === 'mustNotBeBetween'
          ) {
            return {
              operator: c.operator,
              value: c.value,
            };
          } else {
            return {
              operator: c.operator,
              value: parseConstraintValue(c.operator, c.value),
            };
          }
        }),
      }),
    };

    setFormData((prevData) => {
      if (newQualityCheck.level === 'Object') {
        return {
          ...prevData,
          schema: {
            ...prevData.schema,
            quality: [...prevData.schema.quality, qualityCheck],
          },
        };
      } else {
        const updatedProperties = prevData.schema.properties.map((prop) =>
          prop.name === newQualityCheck.property
            ? { ...prop, quality: [...(prop.quality || []), qualityCheck] }
            : prop
        );
        return {
          ...prevData,
          schema: {
            ...prevData.schema,
            properties: updatedProperties,
          },
        };
      }
    });

    resetNewConstraint();
    resetNewQualityCheck();
  };

  const resetNewConstraint = () => {
    setNewConstraint({
      operator: '',
      value: '',
      valueMin: '',
      valueMax: '',
    });
  };

  const resetNewQualityCheck = () => {
    setNewQualityCheck({
      name: '',
      level: '',
      property: '',
      type: 'SQL',
      query: '',
      constraints: [],
    });
  };

  const handleRemoveQualityCheck = (
    propertyIndex: number | null,
    qcIndex: number
  ) => {
    setFormData((prevData) => {
      if (propertyIndex === null) {
        // Remove object-level quality check
        return {
          ...prevData,
          schema: {
            ...prevData.schema,
            quality:
              prevData.schema.quality?.filter((_, i) => i !== qcIndex) || [],
          },
        };
      } else {
        // Remove property-level quality check
        const updatedProperties = prevData.schema.properties.map(
          (prop, index) =>
            index === propertyIndex
              ? {
                  ...prop,
                  quality: prop.quality?.filter((_, i) => i !== qcIndex) || [],
                }
              : prop
        );
        return {
          ...prevData,
          schema: {
            ...prevData.schema,
            properties: updatedProperties,
          },
        };
      }
    });
  };

  const handleAddConstraint = () => {
    if (isConstraintValid()) {
      const constraintValue =
        newConstraint.operator === 'mustBeBetween' ||
        newConstraint.operator === 'mustNotBeBetween'
          ? [newConstraint.valueMin, newConstraint.valueMax]
          : newConstraint.value;
      setNewQualityCheck((prev) => ({
        ...prev,
        constraints: [
          ...prev.constraints,
          {
            operator: newConstraint.operator,
            value: constraintValue,
          },
        ],
      }));
      resetNewConstraint();
    }
  };

  const isQualityCheckValid = (): boolean => {
    return (
      newQualityCheck.name.trim() !== '' &&
      newQualityCheck.level !== '' &&
      newQualityCheck.type !== '' &&
      newQualityCheck.query.trim() !== '' &&
      (newQualityCheck.level !== 'Property' || newQualityCheck.property !== '')
    );
  };

  const isConstraintValid = (): boolean => {
    if (
      newConstraint.operator === 'mustBeBetween' ||
      newConstraint.operator === 'mustNotBeBetween'
    ) {
      return (
        newConstraint.valueMin.trim() !== '' &&
        newConstraint.valueMax.trim() !== '' &&
        !isNaN(Number(newConstraint.valueMin)) &&
        !isNaN(Number(newConstraint.valueMax))
      );
    }
    return newConstraint.operator !== '' && newConstraint.value.trim() !== '';
  };

  const parseConstraintValue = (
    operator: string,
    value: ConstraintValueType
  ): ConstraintValueType => {
    if (operator === 'mustBeBetween' || operator === 'mustNotBeBetween') {
      if (Array.isArray(value)) {
        const [min, max] = value;
        if (
          typeof min !== 'string' ||
          typeof max !== 'string' ||
          isNaN(Number(min)) ||
          isNaN(Number(max))
        ) {
          throw new Error(
            'Invalid value format for BETWEEN operators: must be [number, number]'
          );
        }
        return [Number(min), Number(max)];
      }
      throw new Error(
        'Invalid value format for BETWEEN operators: expected array'
      );
    } else if (typeof value === 'string') {
      if (value.toLowerCase() === 'true' || value.toLowerCase() === 'false') {
        return value.toLowerCase() === 'true';
      } else if (!isNaN(Number(value))) {
        return Number(value);
      }
      return value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      return value;
    }
    throw new Error('Invalid value format');
  };

  const transformToYamlFormat = (schema: {
    name: string;
    physicalType: string;
    properties: any[];
    example: any[];
    quality: QualityCheck[];
  }) => {
    const transformQualityCheck = (check: QualityCheck): YamlQualityCheck => {
      const transformed: YamlQualityCheck = {
        name: check.name,
        type: check.type.toLowerCase(),
        query: check.query,
      };

      // Transform quality check constraints
      if (check.constraints) {
        check.constraints.forEach((constraint) => {
          transformed[constraint.operator] = constraint.value;
        });
      }

      return transformed;
    };

    const transformedProperties = schema.properties.map(
      (property): YamlProperty => {
        const { constraints, quality, ...rest } = property;
        const result: YamlProperty = { ...rest };

        // Transform property constraints
        if (constraints) {
          constraints.forEach((constraint: string) => {
            const key = constraint
              .toLowerCase()
              .replace(/\s+(\w)/g, (_, letter) => letter.toUpperCase())
              .replace(/\s+/g, '');
            result[key] = true;
          });
        }

        // Transform property-level quality checks
        if (quality) {
          result.quality = quality.map(transformQualityCheck);
        }

        return result;
      }
    );

    // Transform schema-level quality checks
    const transformedQuality = schema.quality?.map(transformQualityCheck) || [];

    return {
      ...schema,
      properties: transformedProperties,
      quality: transformedQuality,
    };
  };

  const handleDummyDataChange = (
    rowIndex: number,
    fieldName: string,
    value: any
  ) => {
    const updatedRows = [...dummyRows];
    updatedRows[rowIndex] = { ...updatedRows[rowIndex], [fieldName]: value };
    setDummyRows(updatedRows);

    const allErrors = new Set<string>();
    updatedRows.forEach((row, idx) => {
      const { isValid, errors } = validateDummyData(
        row,
        formData.schema.properties,
        updatedRows,
        idx,
        t
      );
      if (!isValid) {
        errors.forEach((error) => allErrors.add(error));
      }
    });
    setDummyDataErrors(Array.from(allErrors));
  };

  const addDummyRow = () => {
    if (dummyRows.length < 10) {
      setDummyRows([...dummyRows, {}]);
    }
  };

  const removeDummyRow = (index: number) => {
    const updatedRows = dummyRows.filter((_, i) => i !== index);
    setDummyRows(updatedRows.length > 0 ? updatedRows : [{}]);

    const allErrors = new Set<string>();
    updatedRows.forEach((row, idx) => {
      const { isValid, errors } = validateDummyData(
        row,
        formData.schema.properties,
        updatedRows,
        idx,
        t
      );
      if (!isValid) {
        errors.forEach((error) => allErrors.add(error));
      }
    });
    setDummyDataErrors(Array.from(allErrors));
  };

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

  const isPropertyValid = (): boolean => {
    return (
      isValidObjectOrPropertyName(newProperty.name, t).isValid &&
      newProperty.name.trim() !== '' &&
      newProperty.logicalType !== ''
    );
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

  const isFormValid = () => {
    const hasValidDummyData = dummyRows.some(
      (row) =>
        Object.keys(row).length > 0 &&
        Object.values(row).some((value) => value !== '' && value != null)
    );

    return (
      formData.name &&
      (formData.description.purpose ||
        formData.description.limitations ||
        formData.description.usage) &&
      formData.status &&
      formData.schema.name &&
      isValidObjectOrPropertyName(formData.schema.name, t).isValid &&
      formData.schema.physicalType &&
      formData.schema.properties.length > 0 &&
      hasValidDummyData &&
      dummyDataErrors.length === 0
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
        schema: transformToYamlFormat({
          ...formData.schema,
          example: dummyRows.filter(
            (row) =>
              Object.keys(row).length > 0 &&
              Object.values(row).some((value) => value !== '' && value != null)
          ),
        }),
      };

      await updateDataContract({
        id: id as string,
        body: {
          ...transformedFormData,
          schema: {
            ...(transformedFormData.schema as YamlSchema),
            quality:
              (transformedFormData.schema as YamlSchema).quality ?? 'default',
          },
        },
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
                    .filter(
                      (k) =>
                        k !== 'name' && k !== 'logicalType' && k !== 'quality'
                    )
                    .map((constraint) =>
                      constraint
                        .replace(/([A-Z])/g, ' $1')
                        .toUpperCase()
                        .trim()
                    ),
                  quality: property.quality?.map((qc: QualityCheck) => ({
                    name: qc.name,
                    level: 'Property',
                    property: property.name,
                    type: qc.type.toUpperCase(),
                    query: qc.query,
                    constraints: Object.keys(qc)
                      .filter((k) => QUALITY_CHECK_OPERATORS.includes(k))
                      .map((operator) => ({
                        operator,
                        value: (qc as Record<string, any>)[operator],
                      })),
                  })),
                })) || [],
              example: contractData.schema.example || [{}],
              quality:
                contractData.schema.quality?.map((qc) => ({
                  name: qc.name,
                  level: 'Object',
                  type: qc.type.toUpperCase(),
                  query: qc.query,
                  constraints: Object.keys(qc)
                    .filter((k) => QUALITY_CHECK_OPERATORS.includes(k))
                    .map((operator) => ({
                      operator,
                      value: (qc as Record<string, any>)[operator],
                    })),
                })) || [],
            }
          : {
              name: '',
              physicalType: '',
              properties: [],
              example: [{}],
              quality: [],
            },
      });
      setDummyRows(contractData.schema?.example || [{}]);
    }
  }, [contractData]);

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center">
        <div className="bg-white rounded-lg p-6 flex items-center space-x-3">
          <Loader2 className="w-6 h-6 animate-spin text-primary-600" />
          <span className="text-lg font-medium">
            {t('dataContract.loading')}
          </span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center">
        <div className="bg-white rounded-lg p-6 flex items-center space-x-3">
          <AlertCircle className="w-6 h-6 text-red-600" />
          <span className="text-lg font-medium text-red-600">
            {t('dataContract.errorLoadingContract')}
          </span>
        </div>
      </div>
    );
  }

  if (!panelState) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-[1000] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
          <div className="flex items-center space-x-3">
            <Edit3 className="w-6 h-6 text-primary-600" />
            <h2 className="text-xl font-semibold text-gray-900">
              {t('dataContract.editDataContract.drawerTitle')}
            </h2>
          </div>
          <button
            onClick={closePanel}
            className="p-2 hover:bg-gray-200 rounded-lg transition-colors duration-200"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="overflow-y-auto max-h-[calc(90vh-140px)]">
          <div className="p-6 space-y-8">
            <div className="space-y-6">
              <div className="flex items-center space-x-2">
                <Info className="w-5 h-5 text-primary-600" />
                <h3 className="text-lg font-semibold text-gray-900">
                  Basic Information
                </h3>
              </div>

              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('dataContract.addDataContract.dataContractNameLabel')}
                  <span className="text-red-500 ml-1">*</span>
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg bg-gray-100 text-gray-500 cursor-not-allowed focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                  placeholder={t(
                    'dataContract.addDataContract.dataContractNameLabel'
                  )}
                  readOnly
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('dataContract.addDataContract.dataContractStatusLabel')}
                  <span className="text-red-500 ml-1">*</span>
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => handleInputChange('status', e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                >
                  <option value="">Select status...</option>
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status.toLowerCase()}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-6">
              <div className="flex items-center space-x-2">
                <FileText className="w-5 h-5 text-primary-600" />
                <h3 className="text-lg font-semibold text-gray-900">
                  Description
                </h3>
              </div>

              <div className="grid grid-cols-1 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.descriptionPurposeLabel')}
                  </label>
                  <textarea
                    value={formData.description.purpose}
                    onChange={(e) =>
                      handleDescriptionChange('purpose', e.target.value)
                    }
                    maxLength={300}
                    rows={3}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200 resize-none"
                    placeholder={t(
                      'dataContract.addDataContract.descriptionPurposePlaceholder'
                    )}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t(
                      'dataContract.addDataContract.descriptionLimitationsLabel'
                    )}
                  </label>
                  <textarea
                    value={formData.description.limitations}
                    onChange={(e) =>
                      handleDescriptionChange('limitations', e.target.value)
                    }
                    maxLength={300}
                    rows={3}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200 resize-none"
                    placeholder={t(
                      'dataContract.addDataContract.descriptionLimitationsPlaceholder'
                    )}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.descriptionUsageLabel')}
                  </label>
                  <textarea
                    value={formData.description.usage}
                    onChange={(e) =>
                      handleDescriptionChange('usage', e.target.value)
                    }
                    maxLength={300}
                    rows={3}
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200 resize-none"
                    placeholder={t(
                      'dataContract.addDataContract.descriptionUsagePlaceholder'
                    )}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="flex items-center space-x-2">
                <Database className="w-5 h-5 text-primary-600" />
                <h3 className="text-lg font-semibold text-gray-900">
                  Schema Configuration
                </h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.ObjectNameLabel')}
                  </label>
                  <input
                    type="text"
                    value={formData.schema.name}
                    onChange={(e) =>
                      handleInputChange('schema', {
                        ...formData.schema,
                        name: e.target.value,
                      })
                    }
                    className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200 ${
                      formData.schema.name &&
                      !isValidObjectOrPropertyName(formData.schema.name, t)
                        .isValid
                        ? 'border-red-300 bg-red-50'
                        : 'border-gray-300'
                    }`}
                    placeholder={t(
                      'dataContract.addDataContract.objectNamePlaceholder'
                    )}
                  />
                  {formData.schema.name &&
                    !isValidObjectOrPropertyName(formData.schema.name, t)
                      .isValid && (
                      <p className="mt-1 text-sm text-red-600">
                        {
                          isValidObjectOrPropertyName(formData.schema.name, t)
                            .errorMessage
                        }
                      </p>
                    )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.physicalTypeLabel')}
                  </label>
                  <select
                    value={formData.schema.physicalType}
                    onChange={(e) =>
                      handleInputChange('schema', {
                        ...formData.schema,
                        physicalType: e.target.value,
                      })
                    }
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                  >
                    <option value="">Select type...</option>
                    {DATA_OBJECT_TYPES.map((type) => (
                      <option key={type} value={type.toLowerCase()}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-4">
                  {t('dataContract.addDataContract.propertiesLabel')}
                </label>

                {formData.schema.properties.length > 0 && (
                  <div className="mb-6 overflow-hidden border border-gray-200 rounded-lg">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Property Name
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Type
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Constraints
                          </th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {formData.schema.properties.map((property, index) => (
                          <tr
                            key={index}
                            className="hover:bg-gray-50 transition-colors duration-150"
                          >
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex items-center">
                                <Tag className="w-4 h-4 text-gray-400 mr-2" />
                                <span className="text-sm font-medium text-gray-900">
                                  {property.name}
                                </span>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-100 text-primary-800">
                                {property.logicalType}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex flex-wrap gap-1">
                                {property.constraints?.map(
                                  (constraint, idx) => (
                                    <span
                                      key={idx}
                                      className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-800"
                                    >
                                      {constraint}
                                    </span>
                                  )
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                              <div className="flex items-center space-x-2">
                                <button
                                  onClick={() => handleEditProperty(index)}
                                  className="text-primary-600 hover:text-primary-900 transition-colors duration-200"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => handleDeleteProperty(index)}
                                  className="text-red-600 hover:text-red-900 transition-colors duration-200"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Add/Edit Property Form */}
                <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
                  <h4 className="text-sm font-medium text-gray-900 mb-4">
                    {editingPropertyIndex !== null
                      ? 'Edit Property'
                      : 'Add New Property'}
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Property Name
                      </label>
                      <input
                        type="text"
                        value={newProperty.name}
                        onChange={(e) =>
                          setNewProperty({
                            ...newProperty,
                            name: e.target.value,
                          })
                        }
                        className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
                          newProperty.name &&
                          !isValidObjectOrPropertyName(newProperty.name, t)
                            .isValid
                            ? 'border-red-500'
                            : 'border-gray-300'
                        }`}
                      />
                      {newProperty.name &&
                        !isValidObjectOrPropertyName(newProperty.name, t)
                          .isValid && (
                          <p className="mt-1 text-sm text-red-600">
                            {
                              isValidObjectOrPropertyName(newProperty.name, t)
                                .errorMessage
                            }
                          </p>
                        )}
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Data Type
                      </label>
                      <select
                        value={newProperty.logicalType}
                        onChange={(e) =>
                          setNewProperty({
                            ...newProperty,
                            logicalType: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                      >
                        <option value="">Select type...</option>
                        {LOGICAL_TYPES.map((type) => (
                          <option key={type} value={type.toLowerCase()}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Constraints
                      </label>
                      <select
                        multiple
                        value={newProperty.constraints}
                        onChange={(e) => {
                          const values = Array.from(
                            e.target.selectedOptions,
                            (option) => option.value
                          );
                          setNewProperty({
                            ...newProperty,
                            constraints: values,
                          });
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                        size={3}
                      >
                        {AVAILABLE_CONSTRAINTS.map((constraint) => (
                          <option key={constraint} value={constraint}>
                            {constraint}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="mt-4 flex justify-end">
                    <button
                      onClick={
                        editingPropertyIndex !== null
                          ? handleSaveProperty
                          : handleAddProperty
                      }
                      disabled={!isPropertyValid()}
                      className="inline-flex items-center px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors duration-200 font-medium"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      {editingPropertyIndex !== null
                        ? 'Save Property'
                        : 'Add Property'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Dummy Data Section */}
              {formData.schema.properties.length > 0 && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-4">
                    {t('dataContract.addDataContract.dummyDataLabel')}
                  </label>

                  <div className="overflow-hidden border border-gray-200 rounded-lg">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          {formData.schema.properties.map((prop) => (
                            <th
                              key={prop.name}
                              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                            >
                              <div className="flex items-center">
                                <Tag className="w-3 h-3 mr-1" />
                                {prop.name}
                                <span className="ml-1 text-xs text-gray-400">
                                  ({prop.logicalType})
                                </span>
                              </div>
                            </th>
                          ))}
                          {dummyRows.length > 1 && (
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Actions
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {dummyRows.map((row, rowIndex) => (
                          <tr
                            key={rowIndex}
                            className="hover:bg-gray-50 transition-colors duration-150"
                          >
                            {formData.schema.properties.map((prop) => (
                              <td
                                key={prop.name}
                                className="px-6 py-4 whitespace-nowrap"
                              >
                                <input
                                  type="text"
                                  value={row[prop.name] || ''}
                                  onChange={(e) =>
                                    handleDummyDataChange(
                                      rowIndex,
                                      prop.name,
                                      e.target.value
                                    )
                                  }
                                  placeholder={`Enter ${prop.logicalType} value`}
                                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                                />
                              </td>
                            ))}
                            {dummyRows.length > 1 && (
                              <td className="px-6 py-4 whitespace-nowrap">
                                <button
                                  onClick={() => removeDummyRow(rowIndex)}
                                  className="inline-flex items-center px-2 py-1 bg-red-100 text-red-700 rounded-lg hover:bg-red-200 transition-colors duration-200 text-sm"
                                >
                                  <Minus className="w-3 h-3 mr-1" />
                                  Remove
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {dummyDataErrors.length > 0 && (
                    <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                      <div className="flex items-center mb-2">
                        <AlertCircle className="w-4 h-4 text-red-600 mr-2" />
                        <span className="text-sm font-medium text-red-800">
                          Validation Errors:
                        </span>
                      </div>
                      <ul className="text-sm text-red-700 space-y-1">
                        {dummyDataErrors.map((error, idx) => (
                          <li key={idx}>• {error}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="mt-4 flex justify-between items-center">
                    <button
                      onClick={addDummyRow}
                      disabled={dummyRows.length >= 10}
                      className="inline-flex items-center px-4 py-2 bg-primary-100 text-primary-700 rounded-lg hover:bg-primary-200 disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors duration-200 font-medium"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Add Row
                    </button>
                    <span className="text-sm text-gray-500">
                      {dummyRows.length} / 10 rows
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Quality Checks Section */}
            <div className="space-y-6">
              <div className="flex items-center space-x-2">
                <Shield className="w-5 h-5 text-primary-600" />
                <h3 className="text-lg font-semibold text-gray-900">
                  {t('dataContract.addDataContract.qualityChecksLabel')}
                </h3>
              </div>
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
              >
                <div className="mb-6">
                  <Table className="min-w-full divide-y divide-gray-200 border border-gray-300">
                    <TableHead className="bg-gray-50">
                      <TableRow>
                        <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          {t(
                            'dataContract.addDataContract.qualityCheckNameLabel'
                          ) || 'Name'}
                        </TableHeaderCell>
                        <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          {t(
                            'dataContract.addDataContract.qualityCheckLevelLabel'
                          ) || 'Level'}
                        </TableHeaderCell>
                        <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          {t(
                            'dataContract.addDataContract.qualityCheckQueryLabel'
                          ) || 'Query'}
                        </TableHeaderCell>
                        <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          {t(
                            'dataContract.addDataContract.qualityCheckConstraintsLabel'
                          ) || 'Constraints'}
                        </TableHeaderCell>
                        <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                          {t('dataContract.editDataContract.actionsLabel') ||
                            'Action'}
                        </TableHeaderCell>
                      </TableRow>
                    </TableHead>
                    <TableBody className="bg-white divide-y divide-gray-200">
                      {formData.schema.quality?.map((qc, qcIndex) => (
                        <TableRow key={`object-qc-${qcIndex}`}>
                          <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {qc.name}
                          </TableCell>
                          <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {t(
                              'dataContract.addDataContract.qualityCheckObjectLabel'
                            )}{' '}
                            : {formData.schema.name}
                          </TableCell>
                          <TableCell className="px-6 py-4 text-sm text-gray-900">
                            {qc.query}
                          </TableCell>
                          <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            {qc.constraints
                              ?.map(
                                (c) =>
                                  `${c.operator}: ${JSON.stringify(c.value)}`
                              )
                              .join(', ') || 'None'}
                          </TableCell>
                          <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                            <Button
                              size="sm"
                              onClick={() =>
                                handleRemoveQualityCheck(null, qcIndex)
                              }
                            >
                              {t(
                                'dataContract.editDataContract.deleteButton'
                              ) || 'Delete'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                      {formData.schema.properties?.flatMap((prop, index) =>
                        prop.quality?.map((qc, qcIndex) => (
                          <TableRow
                            key={`property-${prop.name}-${index}-qc-${qcIndex}`}
                          >
                            <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {qc.name}
                            </TableCell>
                            <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {t(
                                'dataContract.addDataContract.qualityCheckPropertyLabel'
                              )}{' '}
                              : {prop.name}
                            </TableCell>
                            <TableCell className="px-6 py-4 text-sm text-gray-900">
                              {qc.query}
                            </TableCell>
                            <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              {qc.constraints
                                ?.map(
                                  (c) =>
                                    `${c.operator}: ${JSON.stringify(c.value)}`
                                )
                                .join(', ') || 'None'}
                            </TableCell>
                            <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                              <Button
                                size="sm"
                                onClick={() =>
                                  handleRemoveQualityCheck(index, qcIndex)
                                }
                              >
                                {t(
                                  'dataContract.editDataContract.deleteButton'
                                ) || 'Delete'}
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
                <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-lg p-4 sm:p-5 border-2 border-dashed border-primary/30">
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          {t(
                            'dataContract.addDataContract.qualityCheckNameLabel'
                          )}
                        </label>
                        <input
                          type="text"
                          value={newQualityCheck.name}
                          onChange={(e) =>
                            setNewQualityCheck({
                              ...newQualityCheck,
                              name: e.target.value,
                            })
                          }
                          className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          {t(
                            'dataContract.addDataContract.qualityCheckLevelLabel'
                          )}
                        </label>
                        <div className="flex space-x-2">
                          {QUALITY_CHECK_LEVELS.map((level) => (
                            <motion.button
                              key={level}
                              onClick={() =>
                                setNewQualityCheck({
                                  ...newQualityCheck,
                                  level,
                                  property:
                                    level === 'Object'
                                      ? ''
                                      : newQualityCheck.property,
                                })
                              }
                              className={`flex-1 px-4 py-2 rounded-lg border-2 transition-all ${
                                newQualityCheck.level === level
                                  ? 'border-primary bg-primary/10 text-primary'
                                  : 'border-gray-200 hover:border-gray-300 bg-white'
                              }`}
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                            >
                              {level}
                            </motion.button>
                          ))}
                        </div>
                      </div>

                      {newQualityCheck.level === 'Property' && (
                        <div className="sm:col-span-2">
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            {t(
                              'dataContract.addDataContract.qualityCheckPropertyLabel'
                            )}
                          </label>
                          <select
                            value={newQualityCheck.property}
                            onChange={(e) =>
                              setNewQualityCheck({
                                ...newQualityCheck,
                                property: e.target.value,
                              })
                            }
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                          >
                            <option value="">
                              {t(
                                'dataContract.addDataContract.qualityCheckSelectPropertyLabel'
                              )}{' '}
                            </option>
                            {formData.schema.properties.map((prop) => (
                              <option key={prop.name} value={prop.name}>
                                {prop.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          {t(
                            'dataContract.addDataContract.qualityCheckTypeLabel'
                          ) || 'Type'}
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3">
                          {QUALITY_CHECK_TYPES.map((type) => {
                            const TypeIcon = type.icon;
                            return (
                              <motion.button
                                key={type.value}
                                onClick={() =>
                                  setNewQualityCheck({
                                    ...newQualityCheck,
                                    type: type.value,
                                  })
                                }
                                className={`flex items-center gap-2 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                                  newQualityCheck.type === type.value
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-gray-200 hover:border-gray-300 bg-white'
                                }`}
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                              >
                                <div
                                  className={`p-1 rounded ${type.color} text-white`}
                                >
                                  <TypeIcon className="w-3 h-3" />
                                </div>
                                <span className="text-xs sm:text-sm font-medium">
                                  {type.label}
                                </span>
                                {newQualityCheck.type === type.value && (
                                  <motion.div
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    className="ml-auto"
                                  >
                                    <Check className="w-3 h-3 sm:w-4 sm:h-4 text-primary" />
                                  </motion.div>
                                )}
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t(
                          'dataContract.addDataContract.qualityCheckQueryLabel'
                        )}
                      </label>
                      <textarea
                        value={newQualityCheck.query}
                        onChange={(e) =>
                          setNewQualityCheck({
                            ...newQualityCheck,
                            query: e.target.value,
                          })
                        }
                        rows={5}
                        placeholder={t(
                          'dataContract.addDataContract.qualityCheckQueryPlaceholder'
                        )}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none font-mono text-sm"
                      />
                    </div>

                    <div className="space-y-4">
                      <label className="block text-sm font-medium text-gray-700">
                        {t(
                          'dataContract.addDataContract.qualityCheckConstraintsLabel'
                        )}
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <select
                          value={newConstraint.operator}
                          onChange={(e) =>
                            setNewConstraint({
                              ...newConstraint,
                              operator: e.target.value,
                              value: '',
                              valueMin: '',
                              valueMax: '',
                            })
                          }
                          className="sm:col-span-3 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                        >
                          <option value="">
                            {' '}
                            {t(
                              'dataContract.addDataContract.constraintSelectOperatorLabel'
                            )}{' '}
                          </option>
                          {QUALITY_CHECK_OPERATORS.map((operator) => (
                            <option key={operator} value={operator}>
                              {operator}
                            </option>
                          ))}
                        </select>

                        {['mustBeBetween', 'mustNotBeBetween'].includes(
                          newConstraint.operator
                        ) ? (
                          <>
                            <input
                              type="text"
                              value={newConstraint.valueMin}
                              onChange={(e) =>
                                setNewConstraint({
                                  ...newConstraint,
                                  valueMin: e.target.value,
                                })
                              }
                              placeholder={t(
                                'dataContract.addDataContract.constraintMinValueLabel'
                              )}
                              className="px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                            />
                            <input
                              type="text"
                              value={newConstraint.valueMax}
                              onChange={(e) =>
                                setNewConstraint({
                                  ...newConstraint,
                                  valueMax: e.target.value,
                                })
                              }
                              placeholder={t(
                                'dataContract.addDataContract.constraintMaxValueLabel'
                              )}
                              className="px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                            />
                          </>
                        ) : (
                          <input
                            type="text"
                            value={newConstraint.value}
                            onChange={(e) =>
                              setNewConstraint({
                                ...newConstraint,
                                value: e.target.value,
                              })
                            }
                            placeholder={t(
                              'dataContract.addDataContract.constraintValueLabel'
                            )}
                            className="sm:col-span-2 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                          />
                        )}

                        <button
                          onClick={handleAddConstraint}
                          disabled={!isConstraintValid()}
                          className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          {t(
                            'dataContract.addDataContract.addConstraintButton'
                          )}
                        </button>
                      </div>

                      <div className="mt-4 bg-white rounded-lg p-4 border border-gray-200">
                        <h4 className="text-sm font-medium text-gray-700 mb-2">
                          {t(
                            'dataContract.addDataContract.currentConstraintsLabel'
                          )}
                        </h4>
                        {newQualityCheck.constraints.length > 0 ? (
                          <ul className="space-y-2">
                            {newQualityCheck.constraints.map(
                              (constraint, index) => (
                                <li
                                  key={index}
                                  className="flex justify-between items-center p-2 bg-gray-50 rounded"
                                >
                                  <span className="text-sm">
                                    {constraint.operator}:{' '}
                                    {JSON.stringify(constraint.value)}
                                  </span>
                                  <button
                                    onClick={() =>
                                      setNewQualityCheck({
                                        ...newQualityCheck,
                                        constraints:
                                          newQualityCheck.constraints.filter(
                                            (_, i) => i !== index
                                          ),
                                      })
                                    }
                                    className="text-red-500 hover:text-red-700"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </li>
                              )
                            )}
                          </ul>
                        ) : (
                          <p className="text-sm text-gray-500">
                            {t(
                              'dataContract.addDataContract.noConstraintsAdded'
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end pt-4">
                      <button
                        onClick={handleAddQualityCheck}
                        disabled={!isQualityCheckValid()}
                        className="px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        {t(
                          'dataContract.addDataContract.addQualityCheckButton'
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end space-x-3 p-6 border-t border-gray-200 bg-gray-50">
          <button
            onClick={closePanel}
            className="inline-flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors duration-200 font-medium"
          >
            <X className="w-4 h-4 mr-2" />
            {t('dataContract.editDataContract.cancelButton')}
          </button>
          <button
            onClick={handleSubmit(handleSave)}
            disabled={!isFormValid()}
            className="inline-flex items-center px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors duration-200 font-medium"
          >
            {isFormValid() ? (
              <CheckCircle className="w-4 h-4 mr-2" />
            ) : (
              <AlertCircle className="w-4 h-4 mr-2" />
            )}
            {t('dataContract.editDataContract.saveButton')}
          </button>
        </div>
      </div>
    </div>
  );
};
