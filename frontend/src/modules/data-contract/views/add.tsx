import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Database,
  Plus,
  Check,
  TableIcon,
  Shield,
  X,
} from 'lucide-react';
import { useDebounce } from 'use-debounce';

// Import the API hook and validation functions
import {
  useCreateDataContractMutation,
  useCheckDataContractNameQuery,
} from '@/modules/data-contract/data-contract';
import type {
  Property,
  QualityCheck,
  TransformedDataContract,
  ConstraintValueType,
} from '../interface';
import {
  isValidObjectOrPropertyName,
  validateDummyData,
  isValidIdentifier,
} from '@/common/utils/formValidators';

import { transformToYamlFormat, parseConstraintValue } from '../utils/helpers';

import { BasicInfoForm } from '../components/BasicInfoForm';
import { SchemaForm } from '../components/SchemaForm';
import { DummyDataTableForm } from '../components/DummyDataTableForm';
import { QualityCheckForm } from '../components/QualityCheckForm';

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

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [isAddingProperty, setIsAddingProperty] = useState(false);
  const [editingProperty, setEditingProperty] = useState<number | null>(null);
  const [dummyDataErrors, setDummyDataErrors] = useState<string[]>([]);
  const [newProperty, setNewProperty] = useState<Property>({
    name: '',
    logicalType: '',
    constraints: [] as string[],
  });
  const [newQualityCheck, setNewQualityCheck] = useState<{
    name: string;
    description: string;
    level: string;
    property?: string;
    type: string;
    query: string;
    constraints: { operator: string; value: ConstraintValueType }[];
  }>({
    name: '',
    description: '',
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
  const [nameError, setNameError] = useState<string>('');
  const [debouncedName] = useDebounce((formData.name ?? '').trim(), 400);

  //call check-name API only if input exists and frontend validation passes
  const baseNameCheck = isValidIdentifier(formData.name, t);
  const shouldCheck = !!debouncedName && baseNameCheck.isValid;
  const { data: dcNameCheck, isFetching: isCheckingName } =
    useCheckDataContractNameQuery(debouncedName, {
      skip: !shouldCheck,
    });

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
      title: 'Quality Checks (Optional)',
      icon: Shield,
      color: 'from-yellow-500 to-yellow-600',
    },
  ];
  const isLastStep = currentStep === steps.length - 1;
  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  useEffect(() => {
    if (!formData.name) {
      setNameError('');
      return;
    }
    if (!baseNameCheck.isValid) {
      setNameError(baseNameCheck.errorMessage);
      return;
    }
    if (dcNameCheck) {
      if (dcNameCheck.exists || !dcNameCheck.valid) {
        setNameError(
          t('dataContract.addDataContract.formValidation.nameExists')
        );
      } else {
        setNameError('');
      }
    }
  }, [
    formData.name,
    baseNameCheck.isValid,
    baseNameCheck.errorMessage,
    dcNameCheck,
    t,
  ]);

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

  const removeProperty = (index: number) => {
    setFormData((prevData) => ({
      ...prevData,
      schema: {
        ...prevData.schema,
        properties: prevData.schema.properties.filter((_, i) => i !== index),
      },
    }));
  };

  const handleAddQualityCheck = () => {
    const qualityCheck: QualityCheck = {
      name: newQualityCheck.name,
      description: newQualityCheck.description,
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
      description: '',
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
      newQualityCheck.description.trim() !== '' &&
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
    setNameError('');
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
          !!formData.name &&
          isValidIdentifier(formData.name, t).isValid &&
          !nameError && // block when contract name is duplicate or invalid
          (formData.description.purpose ||
            formData.description.limitations ||
            formData.description.usage) &&
          !!formData.status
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
      !!formData.name &&
      isValidIdentifier(formData.name, t).isValid &&
      !nameError &&
      (formData.description.purpose ||
        formData.description.limitations ||
        formData.description.usage) &&
      !!formData.status &&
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
    } catch (err: any) {
      if (err?.status === 409) {
        setNameError(
          t('dataContract.addDataContract.formValidation.nameExists')
        );
        setCurrentStep(0);
        return;
      }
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
    <div
      className="fixed inset-0 z-[10000] bg-black/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      data-testid="dc-add-panel"
    >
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
              data-testid="dc-add-close"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          <div className="flex items-center justify-center space-x-4 sm:space-x-6 lg:space-x-8">
            {steps.map((step, index) => {
              const StepIcon = step.icon;
              const isActive = index === currentStep;
              const wasVisited = visitedSteps.has(index);
              const isCompleted =
                index < currentStep || (wasVisited && isStepValid(index));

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
                <div data-testid="dc-step-basic">
                  <BasicInfoForm
                    formData={{
                      name: formData.name,
                      description: formData.description,
                      status: formData.status,
                    }}
                    onChangeName={(v) => {
                      handleInputChange('name', v);
                      const { isValid, errorMessage } = isValidIdentifier(
                        (v ?? '').trim(),
                        t
                      );
                      setNameError(isValid ? '' : errorMessage);
                    }}
                    onChangeStatus={(v) => handleInputChange('status', v)}
                    onChangeDescription={(k, v) =>
                      handleDescriptionChange(k, v)
                    }
                    nameInvalid={!!nameError}
                    nameError={nameError}
                    nameChecking={isCheckingName}
                  />
                  {nameError && (
                    <motion.p
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="mt-2 text-xs text-red-600"
                    >
                      {nameError}
                    </motion.p>
                  )}
                </div>
              )}
              {currentStep === 1 && (
                <div data-testid="dc-step-schema">
                  <SchemaForm
                    schema={formData.schema}
                    onSchemaChange={(schema) =>
                      handleInputChange('schema', schema)
                    }
                    isAddingProperty={isAddingProperty}
                    setIsAddingProperty={setIsAddingProperty}
                    newProperty={newProperty}
                    setNewProperty={setNewProperty}
                    editingProperty={editingProperty}
                    setEditingProperty={setEditingProperty}
                    handleAddProperty={handleAddProperty}
                    removeProperty={removeProperty}
                  />
                </div>
              )}

              {currentStep === 2 && (
                <div data-testid="dc-step-sample">
                  <DummyDataTableForm
                    dummyRows={dummyRows}
                    formData={{
                      schema: { properties: formData.schema.properties },
                    }}
                    dummyDataErrors={dummyDataErrors}
                    handleDummyDataChange={handleDummyDataChange}
                    addDummyRow={addDummyRow}
                    removeDummyRow={removeDummyRow}
                  />
                </div>
              )}

              {currentStep === 3 && (
                <div data-testid="dc-step-quality">
                  <QualityCheckForm
                    formData={{
                      schema: {
                        name: formData.schema.name,
                        properties: formData.schema.properties,
                        quality: formData.schema.quality,
                      },
                    }}
                    newQualityCheck={newQualityCheck}
                    setNewQualityCheck={setNewQualityCheck}
                    newConstraint={newConstraint}
                    setNewConstraint={setNewConstraint}
                    handleAddConstraint={handleAddConstraint}
                    handleAddQualityCheck={handleAddQualityCheck}
                    handleRemoveQualityCheck={handleRemoveQualityCheck}
                    isConstraintValid={isConstraintValid}
                    isQualityCheckValid={isQualityCheckValid}
                  />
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
              data-testid="dc-prev"
            >
              <ChevronLeft className="w-4 h-4" />
              {t('dataContract.addDataContract.buttons.previous')}
            </motion.button>

            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto order-1 sm:order-2">
              <button
                onClick={handleClosePanel}
                className="px-4 py-2 text-gray-600 hover:text-gray-800 transition-colors text-center"
                data-testid="dc-cancel"
              >
                {t('dataContract.addDataContract.buttons.cancel')}
              </button>

              {currentStep < steps.length - 1 ? (
                <motion.button
                  onClick={nextStep}
                  disabled={
                    !(isLastStep ? isFormValid() : isStepValid(currentStep))
                  }
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all w-full sm:w-auto"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  data-testid="dc-next"
                >
                  {t('dataContract.addDataContract.buttons.next')}
                  <ChevronRight className="w-4 h-4" />
                </motion.button>
              ) : (
                <motion.button
                  onClick={() => {
                    handleSubmit(handleSave)();
                  }}
                  disabled={
                    !(isLastStep ? isFormValid() : isStepValid(currentStep))
                  }
                  className="flex items-center justify-center gap-2 px-4 py-2 bg-gradient-to-r from-green-500 to-green-600 text-white rounded-lg hover:from-green-600 hover:to-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg w-full sm:w-auto"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  data-testid="dc-create"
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
