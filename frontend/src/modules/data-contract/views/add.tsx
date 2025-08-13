import {
  JSXElementConstructor,
  Key,
  ReactElement,
  ReactFragment,
  useState,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Settings,
  Database,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  TableIcon,
  Columns,
  Shield,
  Hash,
  Type,
  Calendar,
  ToggleLeft,
  X,
  Edit3,
  Save,
  Eye,
  Zap,
  Star,
  Lock,
  KeyIcon,
} from 'lucide-react';

import {
  Button,
  Table,
  TableHead,
  TableRow,
  TableHeaderCell,
  TableBody,
  TableCell,
} from '@tremor/react';

// Import the API hook and validation functions
import { useCreateDataContractMutation } from '@/modules/data-contract/data-contract';
import type {
  Property,
  QualityCheck,
  YamlSchema,
  YamlProperty,
  YamlQualityCheck,
  TransformedDataContract,
  ConstraintValueType,
} from '../interface';
import {
  isValidObjectOrPropertyName,
  validateDummyData,
} from '@/common/utils/formValidators';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft', color: 'bg-yellow-500', icon: Edit3 },
  { value: 'active', label: 'Active', color: 'bg-green-500', icon: Zap },
  { value: 'deprecated', label: 'Deprecated', color: 'bg-red-500', icon: Lock },
];

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const DATA_OBJECT_TYPES = [
  { value: 'table', label: 'Table', icon: TableIcon },
  { value: 'view', label: 'View', icon: Eye },
  { value: 'index', label: 'Index', icon: Hash },
];

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const LOGICAL_TYPES = [
  { value: 'string', label: 'STRING', icon: Type, color: 'bg-blue-500' },
  { value: 'integer', label: 'INTEGER', icon: Hash, color: 'bg-green-500' },
  { value: 'bigint', label: 'BIGINT', icon: Hash, color: 'bg-emerald-700' },
  { value: 'double', label: 'DOUBLE', icon: Hash, color: 'bg-purple-500' },
  {
    value: 'timestamp',
    label: 'TIMESTAMP',
    icon: Calendar,
    color: 'bg-orange-500',
  },
  { value: 'datetime', label: 'DATETIME', icon: Calendar, color: 'bg-red-500' },
  {
    value: 'boolean',
    label: 'BOOLEAN',
    icon: ToggleLeft,
    color: 'bg-indigo-500',
  },
];

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const AVAILABLE_CONSTRAINTS = [
  {
    value: 'PRIMARY KEY',
    label: 'Primary Key',
    icon: KeyIcon,
    color: 'bg-yellow-500',
  },
  {
    value: 'REQUIRED',
    label: 'Required',
    icon: AlertCircle,
    color: 'bg-red-500',
  },
  { value: 'UNIQUE', label: 'Unique', icon: Star, color: 'bg-blue-500' },
];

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

  const STATUS_OPTIONS = [
    {
      value: 'draft',
      label: t('dataContract.addDataContract.status.draft'),
      color: 'bg-yellow-500',
      icon: Edit3,
    },
    {
      value: 'active',
      label: t('dataContract.addDataContract.status.active'),
      color: 'bg-green-500',
      icon: Zap,
    },
    {
      value: 'deprecated',
      label: t('dataContract.addDataContract.status.deprecated'),
      color: 'bg-red-500',
      icon: Lock,
    },
  ];

  const DATA_OBJECT_TYPES = [
    {
      value: 'table',
      label: t('dataContract.addDataContract.dataObjectTypes.table'),
      icon: TableIcon,
      disabled: false,
    },
    {
      value: 'view',
      label: t('dataContract.addDataContract.dataObjectTypes.view'),
      icon: Eye,
      disabled: true,
    },
    {
      value: 'index',
      label: t('dataContract.addDataContract.dataObjectTypes.index'),
      icon: Hash,
      disabled: true,
    },
  ];

  const LOGICAL_TYPES = [
    {
      value: 'string',
      label: t('dataContract.addDataContract.logicalTypes.string'),
      icon: Type,
      color: 'bg-blue-500',
    },
    {
      value: 'integer',
      label: t('dataContract.addDataContract.logicalTypes.integer'),
      icon: Hash,
      color: 'bg-green-500',
    },
    {
      value: 'double',
      label: t('dataContract.addDataContract.logicalTypes.double'),
      icon: Hash,
      color: 'bg-purple-500',
    },
    {
      value: 'timestamp',
      label: t('dataContract.addDataContract.logicalTypes.timestamp'),
      icon: Calendar,
      color: 'bg-orange-500',
    },
    {
      value: 'datetime',
      label: t('dataContract.addDataContract.logicalTypes.datetime'),
      icon: Calendar,
      color: 'bg-red-500',
    },
    {
      value: 'boolean',
      label: t('dataContract.addDataContract.logicalTypes.boolean'),
      icon: ToggleLeft,
      color: 'bg-indigo-500',
    },
  ];

  const AVAILABLE_CONSTRAINTS = [
    {
      value: 'PRIMARY KEY',
      label: t('dataContract.addDataContract.constraints.primaryKey'),
      icon: KeyIcon,
      color: 'bg-yellow-500',
    },
    {
      value: 'REQUIRED',
      label: t('dataContract.addDataContract.constraints.required'),
      icon: AlertCircle,
      color: 'bg-red-500',
    },
    {
      value: 'UNIQUE',
      label: t('dataContract.addDataContract.constraints.unique'),
      icon: Star,
      color: 'bg-blue-500',
    },
  ];

  const [currentStep, setCurrentStep] = useState(0);
  const [isAddingProperty, setIsAddingProperty] = useState(false);
  const [editingProperty, setEditingProperty] = useState<number | null>(null);
  const [dummyDataErrors, setDummyDataErrors] = useState<string[]>([]);
  const [newProperty, setNewProperty] = useState({
    name: '',
    logicalType: '',
    constraints: [] as string[],
  });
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
      properties: [] as Property[],
      example: [],
      quality: [] as QualityCheck[],
    },
  });
  const [dummyRows, setDummyRows] = useState<Record<string, any>[]>([{}]);

  const steps = [
    {
      title: t('dataContract.addDataContract.steps.basicInfo'),
      icon: FileText,
      color: 'from-blue-500 to-blue-600',
    },
    {
      title: t('dataContract.addDataContract.steps.schema'),
      icon: Database,
      color: 'from-purple-500 to-purple-600',
    },
    {
      title: t('dataContract.addDataContract.steps.sampleData'),
      icon: TableIcon,
      color: 'from-green-500 to-green-600',
    },
    {
      title: 'Quality Checks',
      icon: Shield,
      color: 'from-yellow-500 to-yellow-600',
    },
  ];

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

  const isPropertyValid = (): boolean => {
    return (
      isValidObjectOrPropertyName(newProperty.name, t).isValid &&
      newProperty.logicalType !== ''
    );
  };

  const handleAddProperty = () => {
    if (editingProperty !== null) {
      setFormData((prevData) => ({
        ...prevData,
        schema: {
          ...prevData.schema,
          properties: prevData.schema.properties.map((prop, index) =>
            index === editingProperty ? { ...newProperty } : prop
          ),
        },
      }));
      setEditingProperty(null);
    } else {
      setFormData((prevData) => ({
        ...prevData,
        schema: {
          ...prevData.schema,
          properties: [...prevData.schema.properties, { ...newProperty }],
        },
      }));
    }

    setNewProperty({ name: '', logicalType: '', constraints: [] });
    setIsAddingProperty(false);
  };

  const startEditProperty = (index: number) => {
    const property = formData.schema.properties[index];
    setNewProperty({ ...property, constraints: property.constraints || [] });
    setEditingProperty(index);
    setIsAddingProperty(true);
  };

  const removeProperty = (index: number) => {
    setFormData((prevData) => ({
      ...prevData,
      schema: {
        ...prevData.schema,
        properties: prevData.schema.properties.filter((_, i) => i !== index),
      },
    }));
  };

  const toggleConstraint = (constraint: string) => {
    setNewProperty((prev) => ({
      ...prev,
      constraints: prev.constraints.includes(constraint)
        ? prev.constraints.filter((c) => c !== constraint)
        : [...prev.constraints, constraint],
    }));
  };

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
    properties: Property[];
    example: any[];
    quality: QualityCheck[];
  }): YamlSchema => {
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
          constraints.forEach((constraint) => {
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
  const resetForm = () => {
    setFormData({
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
        properties: [],
        example: [],
        quality: [],
      },
    });
    setNewProperty({ name: '', logicalType: '', constraints: [] });
    resetNewQualityCheck();
    setDummyRows([{}]);
    setDummyDataErrors([]);
    setCurrentStep(0);
    setIsAddingProperty(false);
    setEditingProperty(null);
  };

  const handleClosePanel = () => {
    resetForm();
    closePanel();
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

  const isStepValid = (step: number) => {
    switch (step) {
      case 0:
        return (
          formData.name &&
          (formData.description.purpose ||
            formData.description.limitations ||
            formData.description.usage) &&
          formData.status
        );
      case 1:
        return (
          formData.schema.name &&
          isValidObjectOrPropertyName(formData.schema.name, t).isValid &&
          formData.schema.physicalType &&
          formData.schema.properties.length > 0
        );
      case 2:
        const hasValidDummyData = dummyRows.some(
          (row) =>
            Object.keys(row).length > 0 &&
            Object.values(row).some((value) => value !== '' && value != null)
        );
        return hasValidDummyData && dummyDataErrors.length === 0;
      case 3:
        const hasObjectQualityChecks = formData.schema.quality.some(
          (qc) => qc.name && qc.type && qc.query
        );
        const hasPropertyQualityChecks = formData.schema.properties.some(
          (prop) => prop.quality?.some((qc) => qc.name && qc.type && qc.query)
        );
        return hasObjectQualityChecks || hasPropertyQualityChecks;
      default:
        return false;
    }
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
      toast.error(t('dataContract.addDataContract.validationError'));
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
      await createDataContract(
        transformedFormData as TransformedDataContract
      ).unwrap();
      toast.success(t('dataContract.addDataContract.successMessage'));
      handleClosePanel();
    } catch (err) {
      toast.error(t('dataContract.addDataContract.errorMessage'));
    }
  };

  const prevStep = () => {
    setCurrentStep((prev) => Math.max(0, prev - 1));
  };

  const nextStep = () => {
    setCurrentStep((prev) => Math.min(steps.length - 1, prev + 1));
  };

  if (!panelState) return null;

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full h-full sm:h-[95vh] lg:h-[90vh] max-w-sm sm:max-w-4xl lg:max-w-6xl xl:max-w-7xl 2xl:max-w-[90rem] flex flex-col overflow-hidden"
      >
        <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-white p-3 sm:p-4 lg:p-6 border-b border-primary/10">
          <div className="flex items-center justify-between mb-3 sm:mb-4">
            <motion.div
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.1 }}
            >
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900">
                {t('dataContract.addDataContract.title')}
              </h2>
              <p className="text-gray-600 text-xs sm:text-sm lg:text-base">
                {t('dataContract.addDataContract.subtitle')}
              </p>
            </motion.div>
            <button
              onClick={handleClosePanel}
              className="p-2 hover:bg-gray-100 rounded-full transition-colors"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          <div className="flex items-center justify-center space-x-4 sm:space-x-6 lg:space-x-8">
            {steps.map((step, index) => {
              const StepIcon = step.icon;
              const isActive = index === currentStep;
              const isCompleted = index < currentStep || isStepValid(index);

              return (
                <motion.div
                  key={index}
                  className="flex items-center"
                  initial={{ y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: index * 0.1 }}
                >
                  <div className="flex flex-col items-center space-y-1 sm:space-y-2">
                    <motion.div
                      className={`relative w-8 h-8 sm:w-10 sm:h-10 lg:w-12 lg:h-12 rounded-full flex items-center justify-center border-2 transition-all duration-500 ${
                        isActive
                          ? `bg-gradient-to-r ${step.color} text-white border-transparent shadow-lg shadow-primary/30`
                          : isCompleted
                            ? 'border-green-500 bg-green-50 text-green-600'
                            : 'border-gray-300 bg-gray-50 text-gray-400'
                      }`}
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                    >
                      {isCompleted && !isActive ? (
                        <motion.div
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{
                            type: 'spring',
                            stiffness: 500,
                            damping: 30,
                          }}
                        >
                          <Check className="w-3 h-3 sm:w-4 sm:h-4 lg:w-5 lg:h-5" />
                        </motion.div>
                      ) : (
                        <StepIcon className="w-3 h-3 sm:w-4 sm:h-4 lg:w-5 lg:h-5" />
                      )}

                      {isActive && (
                        <motion.div
                          className="absolute inset-0 rounded-full border-2 border-white/30"
                          animate={{ scale: [1, 1.2, 1] }}
                          transition={{
                            duration: 2,
                            repeat: Number.POSITIVE_INFINITY,
                          }}
                        />
                      )}
                    </motion.div>

                    <p
                      className={`text-xs sm:text-sm font-semibold text-center ${
                        isActive
                          ? 'text-primary'
                          : isCompleted
                            ? 'text-green-600'
                            : 'text-gray-500'
                      }`}
                    >
                      {step.title}
                    </p>
                  </div>

                  {index < steps.length - 1 && (
                    <motion.div
                      className={`w-8 sm:w-12 lg:w-16 h-0.5 mx-2 sm:mx-3 lg:mx-4 rounded-full transition-all duration-500 ${
                        index < currentStep ? 'bg-green-500' : 'bg-gray-200'
                      }`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ delay: index * 0.1 + 0.2 }}
                    />
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-hidden relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ x: 300, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -300, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className="absolute inset-0 p-3 sm:p-4 lg:p-6 overflow-y-auto"
            >
              {currentStep === 0 && (
                <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
                  <motion.div
                    className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 sm:gap-6"
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                  >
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
                        onChange={(e) =>
                          handleInputChange('name', e.target.value)
                        }
                        placeholder={t(
                          'createDataContract.placeholders.contractName'
                        )}
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                      />
                    </div>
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
                          return (
                            <motion.button
                              key={status.value}
                              onClick={() =>
                                handleInputChange('status', status.value)
                              }
                              className={`flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                                formData.status === status.value
                                  ? 'border-primary bg-primary/10 text-primary'
                                  : 'border-gray-200 hover:border-gray-300 bg-white'
                              }`}
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                            >
                              <div
                                className={`w-3 h-3 rounded-full ${status.color}`}
                              />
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
                          key: 'purpose',
                          label: t('dataContract.addDataContract.labels.purpose'),
                          placeholder: t(
                            'createDataContract.placeholders.purpose'
                          ),
                        },
                        {
                          key: 'limitations',
                          label: t('dataContract.addDataContract.labels.limitations'),
                          placeholder: t(
                            'createDataContract.placeholders.limitations'
                          ),
                        },
                        {
                          key: 'usage',
                          label: t('dataContract.addDataContract.labels.usage'),
                          placeholder: t(
                            'createDataContract.placeholders.usage'
                          ),
                        },
                      ].map((field, index) => (
                        <motion.div
                          key={field.key}
                          initial={{ y: 20, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ delay: 0.3 + index * 0.1 }}
                        >
                          <label className="block text-sm font-medium text-gray-700 mb-2">
                            {field.label}
                          </label>
                          <textarea
                            value={
                              formData.description[
                                field.key as keyof typeof formData.description
                              ]
                            }
                            onChange={(e) =>
                              handleDescriptionChange(
                                field.key as keyof typeof formData.description,
                                e.target.value
                              )
                            }
                            placeholder={field.placeholder}
                            rows={3}
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none"
                          />
                        </motion.div>
                      ))}
                    </div>
                  </motion.div>
                </div>
              )}

              {currentStep === 1 && (
                <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
                  <motion.div
                    className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6"
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                  >
                    <div className="xl:col-span-2 bg-gradient-to-br from-white to-blue-50 border border-blue-200 rounded-xl p-4 sm:p-5 shadow-sm">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="p-2 bg-blue-100 rounded-lg">
                          <Database className="w-4 h-4 text-blue-600" />
                        </div>
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                          {t('dataContract.addDataContract.sections.objectName')}
                        </h3>
                      </div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('dataContract.addDataContract.labels.dataObjectName')}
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
                        placeholder={t(
                          'createDataContract.placeholders.objectName'
                        )}
                        className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
                          formData.schema.name &&
                          !isValidObjectOrPropertyName(formData.schema.name, t)
                            .isValid
                            ? 'border-red-500'
                            : 'border-gray-300'
                        }`}
                      />
                      {formData.schema.name &&
                        !isValidObjectOrPropertyName(formData.schema.name, t)
                          .isValid && (
                          <p className="mt-1 text-sm text-red-600">
                            {
                              isValidObjectOrPropertyName(
                                formData.schema.name,
                                t
                              ).errorMessage
                            }
                          </p>
                        )}
                    </div>
                    <div className="bg-gradient-to-br from-white to-purple-50 border border-purple-200 rounded-xl p-4 sm:p-5 shadow-sm">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="p-2 bg-purple-100 rounded-lg">
                          <Columns className="w-4 h-4 text-purple-600" />
                        </div>
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                          {t('dataContract.addDataContract.sections.physicalType')}
                        </h3>
                      </div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t('dataContract.addDataContract.labels.physicalType')}
                      </label>
                      <div className="space-y-2">
                        {DATA_OBJECT_TYPES.map((type) => {
                          const TypeIcon = type.icon;
                          return (
                            <motion.button
                              key={type.value}
                              disabled={type.disabled}
                              onClick={() =>
                                handleInputChange('schema', {
                                  ...formData.schema,
                                  physicalType: type.value,
                                })
                              }
                              className={`flex items-center gap-3 w-full p-2 sm:p-3 rounded-lg border-2 transition-all ${
                                type.disabled
                                  ? 'cursor-not-allowed opacity-50 bg-gray-100 border-gray-100 text-gray-400'
                                  : formData.schema.physicalType === type.value
                                    ? 'border-primary bg-primary/10 text-primary'
                                    : 'border-gray-200 hover:border-gray-300 bg-white'
                              }`}
                              whileHover={!type.disabled ? { scale: 1.02 } : {}}
                              whileTap={!type.disabled ? { scale: 0.98 } : {}}
                            >
                              <TypeIcon className="w-4 h-4" />
                              <span className="font-medium">{type.label}</span>
                            </motion.button>
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>

                  <motion.div
                    className="bg-gradient-to-br from-white to-gray-50 border border-gray-200 rounded-xl p-4 sm:p-5 shadow-sm"
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.2 }}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-gray-100 rounded-lg">
                          <TableIcon className="w-4 h-4 text-gray-600" />
                        </div>
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                          {t('dataContract.addDataContract.sections.properties')}
                        </h3>
                      </div>

                      <motion.button
                        onClick={() => setIsAddingProperty(true)}
                        className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors w-full sm:w-auto justify-center"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                      >
                        <Plus className="w-4 h-4" />
                        {t('dataContract.addDataContract.buttons.addProperty')}
                      </motion.button>
                    </div>
                    <AnimatePresence>
                      {formData.schema.properties.length > 0 && (
                        <motion.div
                          className="mb-4"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                        >
                          <div className="bg-gradient-to-r from-primary/5 to-primary/10 rounded-lg p-3 sm:p-4">
                            {/* Desktop Table View */}
                            <div className="hidden lg:block">
                              <div className="grid grid-cols-12 gap-4 font-medium text-sm text-gray-700 mb-3 px-2">
                                <div className="col-span-4 flex items-center gap-2">
                                  <Hash className="w-4 h-4 text-primary" />
                                  {t('dataContract.addDataContract.labels.propertyName')}
                                </div>
                                <div className="col-span-3 flex items-center gap-2">
                                  <Database className="w-4 h-4 text-primary" />
                                  {t('dataContract.addDataContract.labels.type')}
                                </div>
                                <div className="col-span-4 flex items-center gap-2">
                                  <Shield className="w-4 h-4 text-primary" />
                                  {t('dataContract.addDataContract.labels.constraints')}
                                </div>
                                <div className="col-span-1 text-center">
                                  {t('dataContract.addDataContract.labels.actions')}
                                </div>
                              </div>
                              {formData.schema.properties.map(
                                (property, index) => {
                                  const typeInfo = LOGICAL_TYPES.find(
                                    (t) => t.value === property.logicalType
                                  );
                                  const TypeIcon = typeInfo?.icon || Hash;

                                  return (
                                    <motion.div
                                      key={index}
                                      className="grid grid-cols-12 gap-4 items-center py-3 px-2 bg-white rounded-lg mb-2 shadow-sm border border-primary/10"
                                      initial={{ opacity: 0, y: 20 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      transition={{ delay: index * 0.1 }}
                                      whileHover={{ scale: 1.01 }}
                                    >
                                      <div className="col-span-4 font-semibold text-gray-900 flex items-center gap-2">
                                        <Hash className="w-4 h-4 text-gray-400" />
                                        {property.name}
                                      </div>
                                      <div className="col-span-3">
                                        <div
                                          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-white text-sm font-medium ${typeInfo?.color || 'bg-gray-500'}`}
                                        >
                                          <TypeIcon className="w-3 h-3" />
                                          {property.logicalType.toUpperCase()}
                                        </div>
                                      </div>
                                      <div className="col-span-4">
                                        <div className="flex flex-wrap gap-1">
                                          {property.constraints?.map(
                                            (
                                              constraint:
                                                | string
                                                | number
                                                | boolean
                                                | ReactElement<
                                                    any,
                                                    | string
                                                    | JSXElementConstructor<any>
                                                  >
                                                | ReactFragment
                                                | null
                                                | undefined,
                                              idx: Key | null | undefined
                                            ) => {
                                              const constraintInfo =
                                                AVAILABLE_CONSTRAINTS.find(
                                                  (c) => c.value === constraint
                                                );
                                              const ConstraintIcon =
                                                constraintInfo?.icon || Shield;

                                              return (
                                                <div
                                                  key={idx}
                                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-white text-xs font-medium ${constraintInfo?.color || 'bg-gray-500'}`}
                                                >
                                                  <ConstraintIcon className="w-3 h-3" />
                                                  {constraint}
                                                </div>
                                              );
                                            }
                                          )}
                                        </div>
                                      </div>
                                      <div className="col-span-1 flex justify-center gap-1">
                                        <motion.button
                                          onClick={() =>
                                            startEditProperty(index)
                                          }
                                          className="p-1 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                          whileHover={{ scale: 1.1 }}
                                          whileTap={{ scale: 0.9 }}
                                        >
                                          <Edit3 className="w-4 h-4" />
                                        </motion.button>
                                        <motion.button
                                          onClick={() => removeProperty(index)}
                                          className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                                          whileHover={{ scale: 1.1 }}
                                          whileTap={{ scale: 0.9 }}
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </motion.button>
                                      </div>
                                    </motion.div>
                                  );
                                }
                              )}
                            </div>

                            <div className="lg:hidden space-y-3">
                              {formData.schema.properties.map(
                                (property, index) => {
                                  const typeInfo = LOGICAL_TYPES.find(
                                    (t) => t.value === property.logicalType
                                  );
                                  const TypeIcon = typeInfo?.icon || Hash;

                                  return (
                                    <motion.div
                                      key={index}
                                      className="bg-white rounded-lg p-4 shadow-sm border border-primary/10"
                                      initial={{ opacity: 0, y: 20 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      transition={{ delay: index * 0.1 }}
                                    >
                                      <div className="flex items-center justify-between mb-3">
                                        <div className="font-semibold text-gray-900 flex items-center gap-2">
                                          <Hash className="w-4 h-4 text-gray-400" />
                                          {property.name}
                                        </div>
                                        <div className="flex gap-1">
                                          <motion.button
                                            onClick={() =>
                                              startEditProperty(index)
                                            }
                                            className="p-2 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                                            whileHover={{ scale: 1.1 }}
                                            whileTap={{ scale: 0.9 }}
                                          >
                                            <Edit3 className="w-4 h-4" />
                                          </motion.button>
                                          <motion.button
                                            onClick={() =>
                                              removeProperty(index)
                                            }
                                            className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                                            whileHover={{ scale: 1.1 }}
                                            whileTap={{ scale: 0.9 }}
                                          >
                                            <Trash2 className="w-4 h-4" />
                                          </motion.button>
                                        </div>
                                      </div>
                                      <div className="space-y-2">
                                        <div
                                          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-white text-sm font-medium ${typeInfo?.color || 'bg-gray-500'}`}
                                        >
                                          <TypeIcon className="w-3 h-3" />
                                          {property.logicalType.toUpperCase()}
                                        </div>
                                        {Array.isArray(property.constraints) &&
                                          property.constraints?.length > 0 && (
                                            <div className="flex flex-wrap gap-1">
                                              {property.constraints?.map(
                                                (
                                                  constraint:
                                                    | string
                                                    | number
                                                    | boolean
                                                    | ReactElement<
                                                        any,
                                                        | string
                                                        | JSXElementConstructor<any>
                                                      >
                                                    | ReactFragment
                                                    | null
                                                    | undefined,
                                                  idx: Key | null | undefined
                                                ) => {
                                                  const constraintInfo =
                                                    AVAILABLE_CONSTRAINTS.find(
                                                      (c) =>
                                                        c.value === constraint
                                                    );
                                                  const ConstraintIcon =
                                                    constraintInfo?.icon ||
                                                    Shield;

                                                  return (
                                                    <div
                                                      key={idx}
                                                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-white text-xs font-medium ${constraintInfo?.color || 'bg-gray-500'}`}
                                                    >
                                                      <ConstraintIcon className="w-3 h-3" />
                                                      {constraint}
                                                    </div>
                                                  );
                                                }
                                              )}
                                            </div>
                                          )}
                                      </div>
                                    </motion.div>
                                  );
                                }
                              )}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <AnimatePresence>
                      {isAddingProperty && (
                        <motion.div
                          className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-lg p-4 sm:p-5 border-2 border-dashed border-primary/30"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{
                            type: 'spring',
                            stiffness: 300,
                            damping: 30,
                          }}
                        >
                          <div className="flex items-center justify-between mb-4">
                            <h4 className="font-semibold text-gray-900 flex items-center gap-2">
                              <Plus className="w-4 h-4 text-primary" />
                              {editingProperty !== null
                                ? t('dataContract.addDataContract.sections.editProperty')
                                : t(
                                    'createDataContract.sections.addNewProperty'
                                  )}
                            </h4>
                            <button
                              onClick={() => {
                                setIsAddingProperty(false);
                                setEditingProperty(null);
                                setNewProperty({
                                  name: '',
                                  logicalType: '',
                                  constraints: [],
                                });
                              }}
                              className="p-1 hover:bg-gray-200 rounded"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="space-y-4">
                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('dataContract.addDataContract.labels.propertyName')}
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
                                placeholder={t(
                                  'createDataContract.placeholders.propertyName'
                                )}
                                className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
                                  newProperty.name &&
                                  !isValidObjectOrPropertyName(
                                    newProperty.name,
                                    t
                                  ).isValid
                                    ? 'border-red-500'
                                    : 'border-gray-300'
                                }`}
                              />
                              {newProperty.name &&
                                !isValidObjectOrPropertyName(
                                  newProperty.name,
                                  t
                                ).isValid && (
                                  <p className="mt-1 text-sm text-red-600">
                                    {
                                      isValidObjectOrPropertyName(
                                        newProperty.name,
                                        t
                                      ).errorMessage
                                    }
                                  </p>
                                )}
                            </div>

                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('dataContract.addDataContract.labels.logicalType')}
                              </label>
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
                                {LOGICAL_TYPES.map((type) => {
                                  const TypeIcon = type.icon;
                                  return (
                                    <motion.button
                                      key={type.value}
                                      onClick={() =>
                                        setNewProperty({
                                          ...newProperty,
                                          logicalType: type.value,
                                        })
                                      }
                                      className={`flex flex-col sm:flex-row items-center gap-2 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                                        newProperty.logicalType === type.value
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
                                      <span className="text-xs sm:text-sm font-medium text-center">
                                        {type.label}
                                      </span>
                                    </motion.button>
                                  );
                                })}
                              </div>
                            </div>

                            <div>
                              <label className="block text-sm font-medium text-gray-700 mb-2">
                                {t('dataContract.addDataContract.labels.constraints')}
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
                                {AVAILABLE_CONSTRAINTS.map((constraint) => {
                                  const ConstraintIcon = constraint.icon;
                                  const isSelected =
                                    newProperty.constraints.includes(
                                      constraint.value
                                    );

                                  return (
                                    <motion.button
                                      key={constraint.value}
                                      onClick={() =>
                                        toggleConstraint(constraint.value)
                                      }
                                      className={`flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                                        isSelected
                                          ? 'border-primary bg-primary/10 text-primary'
                                          : 'border-gray-200 hover:border-gray-300 bg-white'
                                      }`}
                                      whileHover={{ scale: 1.02 }}
                                      whileTap={{ scale: 0.98 }}
                                    >
                                      <div
                                        className={`p-1 rounded ${constraint.color} text-white`}
                                      >
                                        <ConstraintIcon className="w-3 h-3" />
                                      </div>
                                      <span className="text-sm font-medium">
                                        {constraint.label}
                                      </span>
                                      {isSelected && (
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

                            <div className="flex flex-col sm:flex-row gap-3 pt-2">
                              <motion.button
                                onClick={handleAddProperty}
                                disabled={!isPropertyValid()}
                                className="flex items-center justify-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                                whileHover={{ scale: 1.05 }}
                                whileTap={{ scale: 0.95 }}
                              >
                                <Save className="w-4 h-4" />
                                {editingProperty !== null
                                  ? t('dataContract.addDataContract.buttons.update')
                                  : t('dataContract.addDataContract.buttons.add')}
                              </motion.button>

                              <button
                                onClick={() => {
                                  setIsAddingProperty(false);
                                  setEditingProperty(null);
                                  setNewProperty({
                                    name: '',
                                    logicalType: '',
                                    constraints: [],
                                  });
                                }}
                                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
                              >
                                {t('dataContract.addDataContract.buttons.cancel')}
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                </div>
              )}

              {currentStep === 2 && (
                <div className="max-w-7xl mx-auto">
                  <motion.div
                    className="bg-gradient-to-br from-white to-green-50 border border-green-200 rounded-xl p-4 sm:p-5 shadow-sm"
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-3">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-green-100 rounded-lg">
                          <TableIcon className="w-4 h-4 text-green-600" />
                        </div>
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                          {t('dataContract.addDataContract.sections.sampleData')}
                        </h3>
                      </div>

                      <motion.button
                        onClick={addDummyRow}
                        disabled={dummyRows.length >= 10}
                        className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors w-full sm:w-auto justify-center"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                      >
                        <Plus className="w-4 h-4" />
                        {t('dataContract.addDataContract.buttons.addRow')}
                      </motion.button>
                    </div>

                    {formData.schema.properties.length > 0 ? (
                      <div className="bg-gradient-to-r from-green-50 to-blue-50 rounded-lg p-3 sm:p-4">
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-full">
                            <thead>
                              <tr className="border-b-2 border-primary/20">
                                {formData.schema.properties.map(
                                  (prop, index) => {
                                    const typeInfo = LOGICAL_TYPES.find(
                                      (t) => t.value === prop.logicalType
                                    );
                                    const TypeIcon = typeInfo?.icon || Hash;

                                    return (
                                      <motion.th
                                        key={prop.name}
                                        className="text-left p-2 sm:p-3 font-semibold text-gray-900 min-w-[120px]"
                                        initial={{ opacity: 0, y: -10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: index * 0.1 }}
                                      >
                                        <div className="flex items-center gap-2">
                                          <div
                                            className={`p-1 rounded ${typeInfo?.color || 'bg-gray-500'} text-white`}
                                          >
                                            <TypeIcon className="w-3 h-3" />
                                          </div>
                                          <div>
                                            <div className="font-semibold text-sm sm:text-base">
                                              {prop.name}
                                            </div>
                                            <div className="text-xs text-gray-500 font-normal">
                                              {prop.logicalType.toUpperCase()}
                                            </div>
                                          </div>
                                        </div>
                                      </motion.th>
                                    );
                                  }
                                )}
                                {dummyRows.length > 1 && (
                                  <th className="text-center p-2 sm:p-3 font-semibold text-gray-900 min-w-[80px]">
                                    {t('dataContract.addDataContract.labels.actions')}
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              <AnimatePresence>
                                {dummyRows.map((row, rowIndex) => (
                                  <motion.tr
                                    key={rowIndex}
                                    className="border-b border-gray-100 hover:bg-white/70 transition-colors"
                                    initial={{ opacity: 0, x: -20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: 20 }}
                                    transition={{ delay: rowIndex * 0.05 }}
                                  >
                                    {formData.schema.properties.map((prop) => (
                                      <td key={prop.name} className="p-2">
                                        <input
                                          type="text"
                                          value={row[prop.name] || ''}
                                          onChange={(e) => {
                                            handleDummyDataChange(
                                              rowIndex,
                                              prop.name,
                                              e.target.value
                                            );
                                          }}
                                          placeholder={t(
                                            'createDataContract.placeholders.sampleData',
                                            {
                                              type: prop.logicalType.toLowerCase(),
                                            }
                                          )}
                                          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all bg-white text-sm"
                                        />
                                      </td>
                                    ))}
                                    {dummyRows.length > 1 && (
                                      <td className="text-center p-2">
                                        <motion.button
                                          onClick={() =>
                                            removeDummyRow(rowIndex)
                                          }
                                          className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                                          whileHover={{ scale: 1.1 }}
                                          whileTap={{ scale: 0.9 }}
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </motion.button>
                                      </td>
                                    )}
                                  </motion.tr>
                                ))}
                              </AnimatePresence>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-12 text-gray-500">
                        <motion.div
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          transition={{
                            type: 'spring',
                            stiffness: 200,
                            damping: 20,
                          }}
                        >
                          <Database className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-4 opacity-50" />
                          <p className="text-base sm:text-lg font-medium">
                            {t('dataContract.addDataContract.noProperties')}
                          </p>
                          <p className="text-sm">
                            {t('dataContract.addDataContract.defineProperties')}
                          </p>
                        </motion.div>
                      </div>
                    )}
                    {dummyDataErrors.length > 0 && (
                      <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                        <div className="text-sm text-red-600">
                          {dummyDataErrors.map((error, idx) => (
                            <p key={idx} className="flex items-center gap-2">
                              <AlertCircle className="w-4 h-4" />
                              {error}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </motion.div>
                </div>
              )}
              {currentStep === 3 && (
                <div className="max-w-7xl mx-auto">
                  <motion.div
                    className="bg-gradient-to-br from-white to-yellow-50 border border-yellow-200 rounded-xl p-4 sm:p-5 shadow-sm"
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: 0.1 }}
                  >
                    <div className="flex items-center gap-3 mb-4">
                      <div className="p-2 bg-yellow-100 rounded-lg">
                        <Shield className="w-4 h-4 text-yellow-600" />
                      </div>
                      <h3 className="text-base sm:text-lg font-semibold text-gray-900">
                        {t('dataContract.addDataContract.qualityChecksLabel')}
                      </h3>
                    </div>

                    {/* Quality Checks Section */}
                    <motion.div
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.3 }}
                    >
                      {/* Quality Checks Table */}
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
                                {t(
                                  'dataContract.editDataContract.actionsLabel'
                                ) || 'Action'}
                              </TableHeaderCell>
                            </TableRow>
                          </TableHead>
                          <TableBody className="bg-white divide-y divide-gray-200">
                            {/* Object-level quality checks */}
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
                            {/* Property-level quality checks */}
                            {formData.schema.properties?.flatMap(
                              (prop, index) =>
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
                                          handleRemoveQualityCheck(
                                            index,
                                            qcIndex
                                          )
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

                      {/* Add New Quality Check Form */}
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
                                    {' '}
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

                          {/* Query field */}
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

                          {/* Constraints section */}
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

                            {/* Constraints list */}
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

                          {/* Submit button */}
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
                  </motion.div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <motion.div
          className="bg-gradient-to-r from-primary/5 via-white to-primary/5 p-3 sm:p-4 border-t border-primary/10"
          initial={{ y: 50, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          <div className="flex flex-col sm:flex-row justify-between items-center gap-3">
            <motion.button
              onClick={prevStep}
              disabled={currentStep === 0}
              className="flex items-center justify-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all w-full sm:w-auto order-2 sm:order-1"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              <ChevronLeft className="w-4 h-4" />
              {t('dataContract.addDataContract.buttons.previous')}
            </motion.button>

            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto order-1 sm:order-2">
              <button
                onClick={handleClosePanel}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 transition-colors text-center"
              >
                {t('dataContract.addDataContract.buttons.cancel')}
              </button>

              {currentStep < steps.length - 1 ? (
                <motion.button
                  onClick={nextStep}
                  disabled={!isStepValid(currentStep)}
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all w-full sm:w-auto"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  {t('dataContract.addDataContract.buttons.next')}
                  <ChevronRight className="w-4 h-4" />
                </motion.button>
              ) : (
                <motion.button
                  onClick={() => {
                    handleSubmit(handleSave)();
                  }}
                  disabled={!isStepValid(currentStep)}
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-lg hover:from-green-600 hover:to-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg w-full sm:w-auto"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Check className="w-4 h-4" />
                  {t('dataContract.addDataContract.buttons.createContract')}
                </motion.button>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
};

export default function Component() {
  const [panelState, setPanelState] = useState(false);
  const { t } = useTranslation();

  return (
    <div className="p-4 sm:p-8 bg-gray-100 min-h-screen">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-4xl font-bold text-gray-900 mb-4">
            {t('dataContract.addDataContract.managementTitle')}
          </h1>
          <p className="text-gray-600 text-base sm:text-lg">
            {t('dataContract.addDataContract.managementSubtitle')}
          </p>
        </div>
        <div className="flex justify-center">
          <motion.button
            onClick={() => setPanelState(true)}
            className="flex items-center gap-3 px-6 sm:px-8 py-3 sm:py-4 bg-gradient-to-r from-primary to-primary/80 text-white rounded-xl shadow-lg hover:shadow-xl transition-all text-base sm:text-lg font-semibold w-full sm:w-auto justify-center"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
          >
            <Plus className="w-5 h-5 sm:w-6 sm:h-6" />
            {t('dataContract.addDataContract.buttons.createNewContract')}
          </motion.button>
        </div>
      </div>

      <AddDataContract
        panelState={panelState}
        closePanel={() => setPanelState(false)}
      />
    </div>
  );
}
