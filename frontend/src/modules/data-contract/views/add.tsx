import { useState, useEffect, useRef } from 'react';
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
  QualityCheckDraft,
  QualityCheckTarget,
  TransformedDataContract,
  ImportApplyPayload,
} from '../interface';
import {
  isValidObjectOrPropertyName,
  validateDummyData,
  isValidIdentifier,
} from '@/common/utils/formValidators';

import {
  agentAccessForNewContract,
  dataContractSchemaError,
  getAgentAccess,
  getDataContractSaveError,
  setAgentAccess,
  transformToYamlFormat,
  parseConstraintValue,
} from '../utils/helpers';
import { isModuleEnabled } from '@/common/utils/modules';
import { createEmptyQualityCheckDraft } from '../utils/quality-templates';

import { BasicInfoForm } from '../components/BasicInfoForm';
import { SchemaForm } from '../components/SchemaForm';
import { DummyDataTableForm } from '../components/DummyDataTableForm';
import { useSampleImportUndo } from '../components/useSampleImportUndo';
import { QualityCheckForm } from '../components/QualityCheckForm';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  useTourWindow,
  useTourWindowStep,
} from '@/common/components/tour/useTourWindow';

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
  // The guided tour can show this window, or walk someone through it.
  const tourWindow = useTourWindow('create-contract');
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
  const [newQualityCheck, setNewQualityCheck] = useState<QualityCheckDraft>(
    createEmptyQualityCheckDraft
  );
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
    customProperties: setAgentAccess(undefined, 'denied'),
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
    const wasEditing = editingProperty !== null;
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
    // Editing closes the form; adding keeps it open for the next property.
    setIsAddingProperty(!wasEditing);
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
  // What the form held before the last import, so "Undo" can put it back.
  const importUndoRef = useRef<{
    schema: typeof formData.schema;
    dummyRows: typeof dummyRows;
    dummyDataErrors: typeof dummyDataErrors;
  } | null>(null);

  const handleUndoImport = () => {
    const before = importUndoRef.current;
    if (!before) return;
    importUndoRef.current = null;
    setFormData((prev) => ({ ...prev, schema: before.schema }));
    setDummyRows(before.dummyRows);
    setDummyDataErrors(before.dummyDataErrors);
  };

  const handleImportSchema = (payload: ImportApplyPayload) => {
    importUndoRef.current = {
      schema: formData.schema,
      dummyRows,
      dummyDataErrors,
    };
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
  // What the sample rows were before the last import, for "Undo".
  const sampleUndo = useSampleImportUndo<{
    rows: typeof dummyRows;
    errors: typeof dummyDataErrors;
  }>();

  const applySampleRows = (rows: Record<string, any>[]) => {
    sampleUndo.save({ rows: dummyRows, errors: dummyDataErrors }, rows.length);
    setDummyRows(rows);
    revalidateDummyRows(rows, formData.schema.properties);
  };

  const handleUndoSampleImport = () => {
    const before = sampleUndo.take();
    if (!before) return;
    setDummyRows(before.rows);
    setDummyDataErrors(before.errors);
  };

  // A new order for the same rows: checked again, because the checks name
  // rows by their place.
  const reorderSampleRows = (rows: Record<string, any>[]) => {
    sampleUndo.end();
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

  const handleSaveQualityCheck = (
    qualityCheck: QualityCheck,
    target: QualityCheckTarget | null
  ) => {
    setFormData((prev) => {
      const objectQuality = [...prev.schema.quality];
      const properties = prev.schema.properties.map((property) => ({
        ...property,
        quality: [...(property.quality ?? [])],
      }));

      if (target) {
        if (target.propertyIndex === null) {
          objectQuality.splice(target.qualityIndex, 1);
        } else {
          properties[target.propertyIndex].quality?.splice(
            target.qualityIndex,
            1
          );
        }
      }

      if (qualityCheck.level === 'Object') {
        const index = target?.propertyIndex === null ? target.qualityIndex : -1;
        if (index >= 0) objectQuality.splice(index, 0, qualityCheck);
        else objectQuality.push(qualityCheck);
        return {
          ...prev,
          schema: {
            ...prev.schema,
            quality: objectQuality,
            properties,
          },
        };
      }
      const propertyIndex = properties.findIndex(
        (property) => property.name === qualityCheck.property
      );
      if (propertyIndex >= 0) {
        const checks = properties[propertyIndex].quality ?? [];
        const index =
          target?.propertyIndex === propertyIndex ? target.qualityIndex : -1;
        if (index >= 0) checks.splice(index, 0, qualityCheck);
        else checks.push(qualityCheck);
        properties[propertyIndex].quality = checks;
      }
      return {
        ...prev,
        schema: { ...prev.schema, quality: objectQuality, properties },
      };
    });
    resetNewConstraint();
    resetNewQualityCheck();
  };

  const resetNewConstraint = () =>
    setNewConstraint({ operator: '', value: '', valueMin: '', valueMax: '' });

  const resetNewQualityCheck = () =>
    setNewQualityCheck(createEmptyQualityCheckDraft());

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
      const rawConstraintValue =
        newConstraint.operator === 'mustBeBetween' ||
        newConstraint.operator === 'mustNotBeBetween'
          ? [newConstraint.valueMin, newConstraint.valueMax]
          : newConstraint.value;
      const constraintValue = parseConstraintValue(
        newConstraint.operator,
        rawConstraintValue
      );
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
      customProperties: setAgentAccess(undefined, 'denied'),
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
      getAgentAccess(formData.customProperties) === 'allowed' ||
      formData.schema.name ||
      formData.schema.physicalType ||
      formData.schema.properties.length ||
      formData.schema.quality.length
    );

  const persistDraft = () => {
    // A look-only tour shows an empty form: it must neither save nor clear a
    // draft someone left.
    if (tourWindow.shown) return;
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

  useTourWindowStep('create-contract', panelState, setCurrentStep);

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
    sampleUndo.end();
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
    sampleUndo.end();
    if (dummyRows.length < 10) setDummyRows([...dummyRows, {}]);
  };

  const removeDummyRow = (index: number) => {
    sampleUndo.end();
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
        customProperties: agentAccessForNewContract(
          formData.customProperties,
          isModuleEnabled('mcp')
        ),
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
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        err.status === 409
      ) {
        setNameError(
          t('dataContract.addDataContract.formValidation.nameExists')
        );
        setCurrentStep(0);
        return;
      }
      setSubmitError(
        dataContractSchemaError(err) ??
          getDataContractSaveError(
            err,
            t('dataContract.addDataContract.errorMessage')
          )
      );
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
        size="lg"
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
        dockedForTour={tourWindow.docked}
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
              agentAccess={getAgentAccess(formData.customProperties)}
              onChangeAgentAccess={(value) =>
                handleInputChange(
                  'customProperties',
                  setAgentAccess(formData.customProperties, value)
                )
              }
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
              handleUndoImport={handleUndoImport}
              onSchemaEditedAfterImport={() => {
                importUndoRef.current = null;
              }}
              onContinue={isStepValid(1) ? nextStep : undefined}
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
              handleUndoSampleImport={handleUndoSampleImport}
              onReorderRows={reorderSampleRows}
              importedRowCount={sampleUndo.importedCount}
              onDismissImportNotice={sampleUndo.dismiss}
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
              handleSaveQualityCheck={handleSaveQualityCheck}
              handleRemoveQualityCheck={handleRemoveQualityCheck}
              isConstraintValid={isConstraintValid}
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
