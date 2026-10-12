import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Plus, FileText, Database, Table2, ShieldCheck } from 'lucide-react';
import { useDebounce } from 'use-debounce';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { useFormDraft } from '@/common/hooks/use-form-draft';
import { DraftBanner } from '@/common/components/ui/DraftBanner';

import {
  useCreateDataContractMutation,
  useCheckDataContractNameQuery,
} from '@/modules/data-contract/data-contract';
import type {
  Property,
  QualityCheck,
  TransformedDataContract,
  ConstraintValueType,
  ImportApplyPayload,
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
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface AddDataContractProps {
  panelState: boolean;
  closePanel: () => void;
  onSuccess?: () => void;
}

export const AddDataContract = ({
  panelState,
  closePanel,
  onSuccess,
}: AddDataContractProps) => {
  const { handleSubmit } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();
  const STEPS: EntityModalStep[] = [
    {
      label: t('dataContract.addDataContract.steps.basicInfo'),
      icon: FileText,
      title: t('dataContract.addDataContract.stepMeta.contractDetails.title'),
      subtitle: t(
        'dataContract.addDataContract.stepMeta.contractDetails.subtitle'
      ),
    },
    {
      label: t('dataContract.addDataContract.steps.schema'),
      icon: Database,
      title: t('dataContract.addDataContract.stepMeta.schemaDefinition.title'),
      subtitle: t(
        'dataContract.addDataContract.stepMeta.schemaDefinition.subtitle'
      ),
    },
    {
      label: t('dataContract.addDataContract.steps.sampleData'),
      icon: Table2,
      title: t('dataContract.addDataContract.stepMeta.sampleData.title'),
      subtitle: t('dataContract.addDataContract.stepMeta.sampleData.subtitle'),
    },
    {
      label: t('dataContract.addDataContract.steps.qualityChecks'),
      icon: ShieldCheck,
      title: t('dataContract.addDataContract.stepMeta.qualityChecks.title'),
      subtitle: t(
        'dataContract.addDataContract.stepMeta.qualityChecks.subtitle'
      ),
    },
  ];
  const [createDataContract] = useCreateDataContractMutation();

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [isAddingProperty, setIsAddingProperty] = useState(false);
  const [editingProperty, setEditingProperty] = useState<number | null>(null);
  const [dummyDataErrors, setDummyDataErrors] = useState<string[]>([]);
  const [pendingSampleRows, setPendingSampleRows] = useState<
    Record<string, any>[] | null
  >(null);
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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [debouncedName] = useDebounce((formData.name ?? '').trim(), 400);

  const baseNameCheck = isValidIdentifier(formData.name, t);
  const shouldCheck = !!debouncedName && baseNameCheck.isValid;
  const { data: dcNameCheck, isFetching: isCheckingName } =
    useCheckDataContractNameQuery(debouncedName, { skip: !shouldCheck });

  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  // Sample/example data rows are excluded from the draft: they're free-text
  // fields where a user could paste a real record, so they're never
  // persisted to localStorage — only the structural parts of the form are.
  type DataContractDraft = {
    formData: typeof formData;
    currentStep: number;
  };

  const { loadDraft, saveDraft, clearDraft } =
    useFormDraft<DataContractDraft>('data-contract');
  const [pendingDraft, setPendingDraft] = useState<DataContractDraft | null>(
    null
  );

  useEffect(() => {
    if (!panelState) {
      setPendingDraft(null);
      return;
    }
    setPendingDraft(loadDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelState]);

  const continueDraft = () => {
    if (!pendingDraft) return;
    setFormData(pendingDraft.formData);
    setCurrentStep(pendingDraft.currentStep);
    setVisitedSteps(
      new Set(Array.from({ length: pendingDraft.currentStep + 1 }, (_, i) => i))
    );
    setPendingDraft(null);
  };

  const discardDraft = () => {
    clearDraft();
    setPendingDraft(null);
  };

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

  // Run validateDummyData across every row (the same checks the
  // Sample Data table applies on edit) so problems in imported rows -- a
  // blank in a REQUIRED column, a duplicate in a UNIQUE one -- surface in
  // the dummyDataErrors panel instead of failing silently later.
  const revalidateDummyRows = (
    rows: Record<string, any>[],
    properties: Property[]
  ) => {
    const allErrors = new Set<string>();
    rows.forEach((row, idx) => {
      const { isValid, errors } = validateDummyData(
        row,
        properties,
        rows,
        idx,
        t
      );
      if (!isValid) errors.forEach((e) => allErrors.add(e));
    });
    setDummyDataErrors(Array.from(allErrors));
  };

  // Apply an imported-schema proposal. Fill-if-empty only -- the
  // import never overwrites values the user already typed. Schema import
  // never touches example data (that's a separate action, see
  // handleImportSampleData below), but replacing every column still
  // invalidates any sample rows keyed to the old ones.
  const handleImportSchema = (payload: ImportApplyPayload) => {
    const appliedProperties = payload.replaceAll
      ? payload.properties
      : [...formData.schema.properties, ...payload.properties];
    setFormData((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        name:
          !prev.schema.name.trim() && payload.schemaName
            ? payload.schemaName
            : prev.schema.name,
        physicalType:
          !prev.schema.physicalType && payload.physicalType
            ? payload.physicalType
            : prev.schema.physicalType,
        properties: payload.replaceAll
          ? payload.properties
          : [...prev.schema.properties, ...payload.properties],
      },
    }));
    if (payload.replaceAll) {
      setDummyRows([{}]);
      setDummyDataErrors([]);
    } else {
      // New columns may now flag existing rows as missing a REQUIRED value.
      revalidateDummyRows(dummyRows, appliedProperties);
    }
  };

  // Apply example rows imported from a file into the Sample Data step. The
  // import panel already rejected any file whose columns don't exactly
  // match the schema, so this only ever writes into existing columns.
  const applySampleRows = (rows: Record<string, any>[]) => {
    setDummyRows(rows);
    revalidateDummyRows(rows, formData.schema.properties);
  };

  const handleImportSampleData = (rows: Record<string, any>[]) => {
    const hasTypedRows = dummyRows.some((row) =>
      Object.values(row).some((value) => value !== '' && value != null)
    );
    if (hasTypedRows) {
      setPendingSampleRows(rows);
      return;
    }
    applySampleRows(rows);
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
    setSubmitError(null);
  };

  const hasDraftContent = () =>
    !!(
      formData.name ||
      formData.description.purpose ||
      formData.description.limitations ||
      formData.description.usage ||
      formData.status ||
      formData.schema.name ||
      formData.schema.physicalType ||
      formData.schema.properties.length ||
      formData.schema.quality.length
    );

  const persistDraft = () => {
    if (hasDraftContent()) {
      saveDraft({ formData, currentStep });
    } else {
      clearDraft();
    }
  };

  // Autosave the draft while the panel is open, so in-progress input survives
  // a browser refresh/crash rather than only an explicit close. Skipped while
  // a previous draft is still awaiting the user's continue/discard choice, so
  // it isn't clobbered by the still-blank form underneath the banner.
  useEffect(() => {
    if (!panelState || pendingDraft) return;
    const id = setTimeout(persistDraft, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelState, pendingDraft, formData, currentStep]);

  const handleClosePanel = () => {
    if (!pendingDraft) persistDraft();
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
    setSubmitError(null);
    if (!isFormValid()) {
      setSubmitError(t('dataContract.addDataContract.validationError'));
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
      clearDraft();
      resetForm();
      closePanel();
      onSuccess?.();
    } catch (err: any) {
      if (err?.status === 409) {
        setNameError(
          t('dataContract.addDataContract.formValidation.nameExists')
        );
        setCurrentStep(0);
        return;
      }
      setSubmitError(t('dataContract.addDataContract.errorMessage'));
    }
  };

  const prevStep = () => {
    setSubmitError(null);
    setCurrentStep((prev) => Math.max(0, prev - 1));
  };
  const nextStep = () => {
    setSubmitError(null);
    setCurrentStep((prev) => Math.min(STEPS.length - 1, prev + 1));
  };

  return (
    <>
      <EntityModal
        isOpen={panelState}
        onClose={handleClosePanel}
        title={t('dataContract.addDataContract.title')}
        subtitle={t('dataContract.addDataContract.subtitle')}
        steps={STEPS}
        currentStep={currentStep}
        visitedSteps={visitedSteps}
        isStepValid={isStepValid}
        onStepClick={(step) => {
          setSubmitError(null);
          setCurrentStep(step);
        }}
        onPrevious={prevStep}
        onNext={nextStep}
        onSubmit={() => handleSubmit(handleSave)()}
        error={submitError}
        previousLabel={t('dataContract.addDataContract.buttons.previous')}
        nextLabel={t('buttons.next')}
        submitLabel={t('dataContract.addDataContract.buttons.createContract')}
        cancelLabel={t('buttons.cancel')}
        isSubmitDisabled={!isFormValid()}
        data-testid="dc-add-panel"
        closeTestId="dc-add-close"
        prevTestId="dc-prev"
        nextTestId="dc-next"
        cancelTestId="dc-cancel"
        submitTestId="dc-create"
      >
        {pendingDraft && (
          <DraftBanner
            onContinue={continueDraft}
            onDiscard={discardDraft}
            testId="dc-draft-banner"
          />
        )}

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
              onChangeDescription={(k, v) => handleDescriptionChange(k, v)}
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
              onSchemaChange={(schema) => handleInputChange('schema', schema)}
              isAddingProperty={isAddingProperty}
              setIsAddingProperty={setIsAddingProperty}
              newProperty={newProperty}
              setNewProperty={setNewProperty}
              editingProperty={editingProperty}
              setEditingProperty={setEditingProperty}
              handleAddProperty={handleAddProperty}
              removeProperty={removeProperty}
              handleImportSchema={handleImportSchema}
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
              handleImportSampleData={handleImportSampleData}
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
      </EntityModal>
      {pendingSampleRows && (
        <ConfirmationModal
          variant="warning"
          title={t(
            'dataContract.addDataContract.import.confirmOverwriteSampleRowsTitle'
          )}
          message={t(
            'dataContract.addDataContract.import.confirmOverwriteSampleRows'
          )}
          confirmLabel={t('buttons.continue')}
          cancelLabel={t('buttons.cancel')}
          onConfirm={() => applySampleRows(pendingSampleRows)}
          onClose={() => setPendingSampleRows(null)}
        />
      )}
    </>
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
        <Button
          variant="primary"
          size="lg"
          icon={Plus}
          onClick={() => setPanelState(true)}
        >
          {t('dataContract.addDataContract.buttons.createNewContract')}
        </Button>
      </div>
      <AddDataContract
        panelState={panelState}
        closePanel={() => setPanelState(false)}
      />
    </div>
  );
}
