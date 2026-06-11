import { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Plus,
  FileText,
  Database,
  Table2,
  ShieldCheck,
} from 'lucide-react';
import { useDebounce } from 'use-debounce';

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

const STEP_LABELS = [
  'dataContract.addDataContract.steps.basicInfo',
  'dataContract.addDataContract.steps.schema',
  'dataContract.addDataContract.steps.sampleData',
  'dataContract.addDataContract.steps.qualityChecks',
] as const;

const STEP_META = [
  {
    icon: FileText,
    titleKey: 'dataContract.addDataContract.stepMeta.contractDetails.title',
    subtitleKey:
      'dataContract.addDataContract.stepMeta.contractDetails.subtitle',
  },
  {
    icon: Database,
    titleKey: 'dataContract.addDataContract.stepMeta.schemaDefinition.title',
    subtitleKey:
      'dataContract.addDataContract.stepMeta.schemaDefinition.subtitle',
  },
  {
    icon: Table2,
    titleKey: 'dataContract.addDataContract.stepMeta.sampleData.title',
    subtitleKey: 'dataContract.addDataContract.stepMeta.sampleData.subtitle',
  },
  {
    icon: ShieldCheck,
    titleKey: 'dataContract.addDataContract.stepMeta.qualityChecks.title',
    subtitleKey: 'dataContract.addDataContract.stepMeta.qualityChecks.subtitle',
  },
];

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

  const baseNameCheck = isValidIdentifier(formData.name, t);
  const shouldCheck = !!debouncedName && baseNameCheck.isValid;
  const { data: dcNameCheck, isFetching: isCheckingName } =
    useCheckDataContractNameQuery(debouncedName, { skip: !shouldCheck });

  const stepLabels = STEP_LABELS.map((key) => t(key));
  const totalSteps = stepLabels.length;
  const isLastStep = currentStep === totalSteps - 1;

  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  useEffect(() => {
    if (!shouldCheck) return;
    if (dcNameCheck?.exists) {
      setNameError(t('dataContract.addDataContract.formValidation.nameExists'));
    }
  }, [dcNameCheck, shouldCheck, t]);

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleDescriptionChange = (
    key: keyof typeof formData.description,
    value: string
  ) => {
    setFormData((prev) => ({
      ...prev,
      description: { ...prev.description, [key]: value },
    }));
  };

  const handleAddProperty = () => {
    if (editingProperty !== null) {
      setFormData((prev) => ({
        ...prev,
        schema: {
          ...prev.schema,
          properties: prev.schema.properties.map((prop, i) =>
            i === editingProperty ? { ...newProperty } : prop
          ),
        },
      }));
      setEditingProperty(null);
    } else {
      setFormData((prev) => ({
        ...prev,
        schema: {
          ...prev.schema,
          properties: [...prev.schema.properties, { ...newProperty }],
        },
      }));
    }
    setNewProperty({ name: '', logicalType: '', constraints: [] });
    setIsAddingProperty(false);
  };

  const removeProperty = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        properties: prev.schema.properties.filter((_, i) => i !== index),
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
        constraints: newQualityCheck.constraints.map((c) =>
          c.operator === 'mustBeBetween' || c.operator === 'mustNotBeBetween'
            ? { operator: c.operator, value: c.value }
            : {
                operator: c.operator,
                value: parseConstraintValue(c.operator, c.value),
              }
        ),
      }),
    };

    setFormData((prev) => {
      if (newQualityCheck.level === 'Object') {
        return {
          ...prev,
          schema: {
            ...prev.schema,
            quality: [...prev.schema.quality, qualityCheck],
          },
        };
      }
      const updatedProperties = prev.schema.properties.map((prop) =>
        prop.name === newQualityCheck.property
          ? { ...prop, quality: [...(prop.quality || []), qualityCheck] }
          : prop
      );
      return {
        ...prev,
        schema: { ...prev.schema, properties: updatedProperties },
      };
    });
    resetNewConstraint();
    resetNewQualityCheck();
  };

  const resetNewConstraint = () =>
    setNewConstraint({ operator: '', value: '', valueMin: '', valueMax: '' });

  const resetNewQualityCheck = () =>
    setNewQualityCheck({
      name: '',
      description: '',
      level: '',
      property: '',
      type: 'SQL',
      query: '',
      constraints: [],
    });

  const handleRemoveQualityCheck = (
    propertyIndex: number | null,
    qcIndex: number
  ) => {
    setFormData((prev) => {
      if (propertyIndex === null) {
        return {
          ...prev,
          schema: {
            ...prev.schema,
            quality: prev.schema.quality?.filter((_, i) => i !== qcIndex) || [],
          },
        };
      }
      const updatedProperties = prev.schema.properties.map((prop, idx) =>
        idx === propertyIndex
          ? {
              ...prop,
              quality: prop.quality?.filter((_, i) => i !== qcIndex) || [],
            }
          : prop
      );
      return {
        ...prev,
        schema: { ...prev.schema, properties: updatedProperties },
      };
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
          { operator: newConstraint.operator, value: constraintValue },
        ],
      }));
      resetNewConstraint();
    }
  };

  const isQualityCheckValid = (): boolean =>
    newQualityCheck.name.trim() !== '' &&
    newQualityCheck.level !== '' &&
    newQualityCheck.type !== '' &&
    newQualityCheck.query.trim() !== '' &&
    newQualityCheck.description.trim() !== '' &&
    (newQualityCheck.level !== 'Property' || newQualityCheck.property !== '');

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
      description: { purpose: '', limitations: '', usage: '' },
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
    setVisitedSteps(new Set([0]));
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
      if (!isValid) errors.forEach((e) => allErrors.add(e));
    });
    setDummyDataErrors(Array.from(allErrors));
  };

  const addDummyRow = () => {
    if (dummyRows.length < 10) setDummyRows([...dummyRows, {}]);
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
      if (!isValid) errors.forEach((e) => allErrors.add(e));
    });
    setDummyDataErrors(Array.from(allErrors));
  };

  const isStepValid = (step: number) => {
    switch (step) {
      case 0:
        return (
          !!formData.name &&
          isValidIdentifier(formData.name, t).isValid &&
          !nameError &&
          !!(
            formData.description.purpose ||
            formData.description.limitations ||
            formData.description.usage
          ) &&
          !!formData.status
        );
      case 1:
        return !!(
          formData.schema.name &&
          isValidObjectOrPropertyName(formData.schema.name, t).isValid &&
          formData.schema.physicalType &&
          formData.schema.properties.length > 0
        );
      case 2: {
        const hasValidDummyData = dummyRows.some(
          (row) =>
            Object.keys(row).length > 0 &&
            Object.values(row).some((v) => v !== '' && v != null)
        );
        return hasValidDummyData && dummyDataErrors.length === 0;
      }
      case 3:
        return true;
      default:
        return false;
    }
  };

  const isFormValid = () => {
    const hasValidDummyData = dummyRows.some(
      (row) =>
        Object.keys(row).length > 0 &&
        Object.values(row).some((v) => v !== '' && v != null)
    );
    return (
      !!formData.name &&
      isValidIdentifier(formData.name, t).isValid &&
      !nameError &&
      !!(
        formData.description.purpose ||
        formData.description.limitations ||
        formData.description.usage
      ) &&
      !!formData.status &&
      !!(
        formData.schema.name &&
        isValidObjectOrPropertyName(formData.schema.name, t).isValid &&
        formData.schema.physicalType &&
        formData.schema.properties.length > 0
      ) &&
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
              Object.values(row).some((v) => v !== '' && v != null)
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

  const prevStep = () => setCurrentStep((prev) => Math.max(0, prev - 1));
  const nextStep = () =>
    setCurrentStep((prev) => Math.min(totalSteps - 1, prev + 1));

  if (!panelState) return null;

  return (
    <div
      className="fixed inset-0 z-[10000] bg-black/50 flex items-center justify-center p-4"
      data-testid="dc-add-panel"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2 }}
        className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Modal header */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">
              {t('dataContract.addDataContract.title')}
            </h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {t('dataContract.addDataContract.subtitle')}
            </p>
          </div>
          <button
            onClick={handleClosePanel}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
            data-testid="dc-add-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="px-8 py-5 border-b border-[#EBE6E8]">
          <div className="flex items-start justify-between max-w-xl mx-auto">
            {stepLabels.map((label, index) => {
              const isActive = index === currentStep;
              const wasVisited = visitedSteps.has(index);
              const isCompleted =
                index < currentStep || (wasVisited && isStepValid(index));
              const isClickable = isCompleted && !isActive;

              return (
                <div key={index} className="flex items-start flex-1">
                  {/* Step node */}
                  <button
                    type="button"
                    disabled={!isClickable}
                    onClick={() => isClickable && setCurrentStep(index)}
                    className="flex flex-col items-center gap-2 group focus:outline-none w-[80px]"
                  >
                    {/* Circle */}
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold border-2 transition-all duration-200 ${
                        isCompleted
                          ? 'bg-[#56A09A] border-[#56A09A] text-white shadow-sm'
                          : isActive
                            ? 'bg-white border-[#56A09A] text-[#56A09A] shadow-sm'
                            : 'bg-white border-[#EBE6E8] text-[#717171]'
                      } ${isClickable ? 'cursor-pointer group-hover:shadow-md group-hover:scale-105' : 'cursor-default'}`}
                    >
                      {isCompleted && !isActive ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <span className="text-[14px]">{index + 1}</span>
                      )}
                    </div>

                    {/* Label */}
                    <span
                      className={`text-[12px] font-medium text-center leading-tight transition-colors ${
                        isActive
                          ? 'text-[#56A09A]'
                          : isCompleted
                            ? isClickable
                              ? 'text-[#0B0B0B] group-hover:text-[#56A09A]'
                              : 'text-[#0B0B0B]'
                            : 'text-[#717171]'
                      }`}
                    >
                      {label}
                    </span>
                  </button>

                  {/* Connector line */}
                  {index < totalSteps - 1 && (
                    <div className="flex-1 mx-3 mt-5">
                      <div
                        className={`h-[2px] rounded-full transition-all duration-300 ${
                          index < currentStep ? 'bg-[#56A09A]' : 'bg-[#EBE6E8]'
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Step content */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
            >
              {/* Step context header */}
              {(() => {
                const meta = STEP_META[currentStep];
                const Icon = meta.icon;
                return (
                  <div className="flex items-center gap-3 mb-5 pb-5 border-b border-[#EBE6E8]">
                    <div className="w-9 h-9 rounded-[8px] bg-[#56A09A]/10 flex items-center justify-center flex-shrink-0">
                      <Icon className="w-4.5 h-4.5 text-[#56A09A]" />
                    </div>
                    <div>
                      <p className="text-[14px] font-semibold text-[#0B0B0B] leading-5">
                        {t(meta.titleKey)}
                      </p>
                      <p className="text-[12px] text-[#717171] leading-4 mt-0.5">
                        {t(meta.subtitleKey)}
                      </p>
                    </div>
                  </div>
                );
              })()}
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

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#EBE6E8] bg-white">
          <button
            onClick={prevStep}
            disabled={currentStep === 0}
            className="flex items-center gap-1.5 h-[34px] px-4 border border-[#EBE6E8] hover:bg-gray-50 text-[#717171] disabled:opacity-40 disabled:cursor-not-allowed rounded-[6px] text-[13px] font-medium transition-colors"
            data-testid="dc-prev"
          >
            <ChevronLeft className="w-4 h-4" />
            {t('dataContract.addDataContract.buttons.previous')}
          </button>

          <div className="flex items-center gap-3">
            <button
              onClick={handleClosePanel}
              className="h-[34px] px-4 text-[13px] text-[#717171] hover:text-[#0B0B0B] transition-colors"
              data-testid="dc-cancel"
            >
              {t('dataContract.addDataContract.buttons.cancel')}
            </button>

            {isLastStep ? (
              <button
                onClick={() => handleSubmit(handleSave)()}
                disabled={!isFormValid()}
                className="flex items-center gap-1.5 h-[34px] px-5 bg-[#56A09A] hover:bg-[#4a908a] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid="dc-create"
              >
                <Check className="w-4 h-4" />
                {t('dataContract.addDataContract.buttons.createContract')}
              </button>
            ) : (
              <button
                onClick={nextStep}
                disabled={!isStepValid(currentStep)}
                className="flex items-center gap-1.5 h-[34px] px-5 bg-[#56A09A] hover:bg-[#4a908a] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid="dc-next"
              >
                {t('dataContract.addDataContract.buttons.next')}
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default function Component() {
  const [panelState, setPanelState] = useState(false);
  const { t } = useTranslation();

  return (
    <div className="p-8 bg-gray-100 min-h-screen">
      <div className="max-w-4xl mx-auto text-center mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-3">
          {t('dataContract.addDataContract.managementTitle')}
        </h1>
        <p className="text-gray-600">
          {t('dataContract.addDataContract.managementSubtitle')}
        </p>
      </div>
      <div className="flex justify-center">
        <button
          onClick={() => setPanelState(true)}
          className="flex items-center gap-2 px-6 py-3 bg-primary text-white rounded-xl shadow hover:bg-primary/90 transition-colors font-semibold"
        >
          <Plus className="w-5 h-5" />
          {t('dataContract.addDataContract.buttons.createNewContract')}
        </button>
      </div>
      <AddDataContract
        panelState={panelState}
        closePanel={() => setPanelState(false)}
      />
    </div>
  );
}
