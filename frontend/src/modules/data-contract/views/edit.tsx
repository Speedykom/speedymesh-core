import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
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
import { Edit3, AlertCircle } from 'lucide-react';
import { PageLoader } from '@/common/components/ui/PageLoader';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

import type {
  ContractCustomProperty,
  Property,
  QualityCheck,
  QualityCheckDraft,
  QualityCheckTarget,
  TransformedDataContract,
  YamlSchema,
  ImportApplyPayload,
} from '../interface';

import {
  dataContractSchemaError,
  changeAgentAccess,
  getAgentAccess,
  getDataContractSaveError,
  setAgentAccess,
  transformFromYamlFormat,
  transformToYamlFormat,
  parseConstraintValue,
} from '../utils/helpers';
import { createEmptyQualityCheckDraft } from '../utils/quality-templates';

import { BasicInfoForm } from '../components/BasicInfoForm';
import { SchemaForm } from '../components/SchemaForm';
import { DummyDataTableForm } from '../components/DummyDataTableForm';
import { useSampleImportUndo } from '../components/useSampleImportUndo';
import { QualityCheckForm } from '../components/QualityCheckForm';
import { IdentifierChecksPanel } from '../components/IdentifierChecksPanel';
import {
  addIdentifierChecks,
  type IdentifierStandard,
} from '../utils/identifier-checks';

interface EditDataContractProps {
  panelState: boolean;
  /** The contract to edit. Defaults to the one in the page address. */
  contractId?: string;
  closePanel: () => void;
  refetch: () => void;
  onSuccess?: () => void;
}

export const EditDataContract = ({
  panelState,
  contractId,
  closePanel,
  refetch,
  onSuccess,
}: EditDataContractProps) => {
  const { handleSubmit } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();
  const router = useRouter();
  const id = contractId ?? router.query.id;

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
    customProperties: setAgentAccess(undefined, 'denied'),
    schema: {
      name: '',
      physicalType: '',
      properties: [] as Property[],
      example: [] as Record<string, any>[],
      quality: [] as QualityCheck[],
    },
  });

  // Properties
  const [isAddingProperty, setIsAddingProperty] = useState(false);
  const [editingProperty, setEditingProperty] = useState<number | null>(null);
  const [newProperty, setNewProperty] = useState<Property>({
    name: '',
    logicalType: '',
    constraints: [] as string[],
  });

  // Dummy data (examples)
  const [dummyRows, setDummyRows] = useState<Record<string, any>[]>([{}]);
  const [dummyDataErrors, setDummyDataErrors] = useState<string[]>([]);
  const [pendingSampleRows, setPendingSampleRows] = useState<
    Record<string, any>[] | null
  >(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Quality checks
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
  // import never overwrites values the user (or the stored contract) has.
  // Schema import never touches example data (that's a separate action,
  // see handleImportSampleData below), but replacing every column still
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

  const handleAddProperty = () => {
    const wasEditing = editingProperty !== null;
    if (editingProperty !== null) {
      setFormData((prev) => ({
        ...prev,
        schema: {
          ...prev.schema,
          properties: prev.schema.properties.map((p, i) =>
            i === editingProperty ? { ...newProperty } : p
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

  const handleDummyDataChange = (
    rowIndex: number,
    fieldName: string,
    value: any
  ) => {
    sampleUndo.end();
    const updated = [...dummyRows];
    updated[rowIndex] = { ...updated[rowIndex], [fieldName]: value };
    setDummyRows(updated);

    const allErrors = new Set<string>();
    updated.forEach((row, idx) => {
      const { isValid, errors } = validateDummyData(
        row,
        formData.schema.properties,
        updated,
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
    const updated = dummyRows.filter((_, i) => i !== index);
    setDummyRows(updated.length > 0 ? updated : [{}]);

    const allErrors = new Set<string>();
    (updated.length > 0 ? updated : [{}]).forEach((row, idx) => {
      const { isValid, errors } = validateDummyData(
        row,
        formData.schema.properties,
        updated,
        idx,
        t
      );
      if (!isValid) errors.forEach((e) => allErrors.add(e));
    });
    setDummyDataErrors(Array.from(allErrors));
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
    setNewQualityCheck(createEmptyQualityCheckDraft());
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
          {
            operator: newConstraint.operator,
            value: constraintValue,
          },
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

  const isFormValid = () => {
    const hasValidDummyData = dummyRows.some(
      (row) =>
        Object.keys(row).length > 0 &&
        Object.values(row).some((value) => value !== '' && value != null)
    );
    return (
      !!formData.name &&
      (formData.description.purpose ||
        formData.description.limitations ||
        formData.description.usage) &&
      !!formData.status &&
      !!formData.schema.name &&
      isValidObjectOrPropertyName(formData.schema.name, t).isValid &&
      !!formData.schema.physicalType &&
      formData.schema.properties.length > 0 &&
      hasValidDummyData &&
      dummyDataErrors.length === 0
    );
  };

  const handleSave = async () => {
    setSubmitError(null);
    if (!isFormValid()) {
      setSubmitError(t('dataContract.editDataContract.validationError'));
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
      } as TransformedDataContract;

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

      refetch();
      closePanel();
      onSuccess?.();
    } catch (err) {
      setSubmitError(
        dataContractSchemaError(err) ??
          getDataContractSaveError(
            err,
            t('dataContract.editDataContract.errorMessage')
          )
      );
    }
  };

  // Load existing contract data
  useEffect(() => {
    if (!contractData) return;

    loadedCustomProperties.current = contractData.customProperties ?? [];
    setFormData({
      name: contractData.name,
      description: {
        purpose: contractData.description?.purpose || '',
        limitations: contractData.description?.limitations || '',
        usage: contractData.description?.usage || '',
      },
      status: contractData.status,
      // Kept exactly as stored: only an explicit change of the control may
      // touch the agent access entry, which the backend guards separately.
      customProperties: contractData.customProperties ?? [],
      schema: contractData.schema
        ? transformFromYamlFormat(contractData.schema as unknown as YamlSchema)
        : {
            name: '',
            physicalType: '',
            properties: [],
            example: [{}],
            quality: [],
          },
    });

    setDummyRows(contractData.schema?.example || [{}]);
  }, [contractData]);

  const addStandardIdentifierChecks = (standard: IdentifierStandard) =>
    setFormData((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        properties: addIdentifierChecks(prev.schema.properties, standard, () =>
          crypto.randomUUID()
        ),
      },
    }));

  // A product's conformity badge links here with ?identifierChecks=dhis2|fhir:
  // the checks are added to the loaded contract, for the owner to review and
  // save. After the load above, so they land on the contract, not on blanks.
  const identifierChecksFromLink = router.query.identifierChecks;
  const linkedChecksAdded = useRef(false);
  // The custom properties as stored, so switching agent access back restores
  // them exactly instead of writing a new entry.
  const loadedCustomProperties = useRef<ContractCustomProperty[]>([]);
  useEffect(() => {
    if (!contractData || linkedChecksAdded.current) return;
    if (
      identifierChecksFromLink !== 'dhis2' &&
      identifierChecksFromLink !== 'fhir'
    )
      return;
    linkedChecksAdded.current = true;
    addStandardIdentifierChecks(identifierChecksFromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractData, identifierChecksFromLink]);

  if (!panelState) return null;

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4">
        <div className="bg-white rounded-lg p-6">
          <div className="flex items-center justify-center py-12">
            <PageLoader />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4">
        <div className="bg-white rounded-lg p-6 flex items-center gap-3">
          <AlertCircle className="w-6 h-6 text-red-600" />
          <span className="text-lg font-medium text-red-600">
            {t('dataContract.errorLoadingContract')}
          </span>
        </div>
      </div>
    );
  }

  const STEPS: EntityModalStep[] = [
    {
      label: t('dataContract.editDataContract.drawerTitle'),
      icon: Edit3,
      title: t('dataContract.editDataContract.drawerTitle'),
      subtitle: t('dataContract.editDataContract.drawerTitle'),
    },
  ];

  const handleClosePanel = () => {
    setSubmitError(null);
    closePanel();
  };

  return (
    <>
      <EntityModal
        size="lg"
        isOpen={panelState}
        onClose={handleClosePanel}
        title={t('dataContract.editDataContract.drawerTitle')}
        steps={STEPS}
        currentStep={0}
        visitedSteps={new Set([0])}
        isStepValid={() => true}
        onStepClick={() => {}}
        onPrevious={() => {}}
        onNext={() => {}}
        onSubmit={() => handleSubmit(handleSave)()}
        error={submitError}
        submitLabel={t('buttons.saveChanges')}
        cancelLabel={t('buttons.cancel')}
        isSubmitDisabled={!isFormValid()}
        data-testid="dc-edit-panel"
        closeTestId="dc-edit-close"
        submitTestId="dc-edit-save"
        cancelTestId="dc-edit-cancel"
      >
        <div className="space-y-8">
          <BasicInfoForm
            formData={{
              name: formData.name,
              description: formData.description,
              status: formData.status,
            }}
            onChangeName={(v) => handleInputChange('name', v)}
            onChangeStatus={(v) => handleInputChange('status', v)}
            agentAccess={getAgentAccess(formData.customProperties)}
            onChangeAgentAccess={(value) => {
              // Only a real switch may touch the stored entry; re-clicking the
              // selected option must not rewrite it (the backend guards changes).
              if (value === getAgentAccess(formData.customProperties)) return;
              handleInputChange(
                'customProperties',
                changeAgentAccess(
                  loadedCustomProperties.current,
                  formData.customProperties,
                  value
                )
              );
            }}
            onChangeDescription={(k, v) => handleDescriptionChange(k, v)}
            readOnlyName
          />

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
          />

          {formData.schema.properties.length > 0 && (
            <DummyDataTableForm
              dummyRows={dummyRows}
              formData={{ schema: { properties: formData.schema.properties } }}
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
          )}

          <IdentifierChecksPanel
            properties={formData.schema.properties}
            onAdd={addStandardIdentifierChecks}
          />

          <QualityCheckForm
            formData={formData}
            newQualityCheck={newQualityCheck}
            setNewQualityCheck={setNewQualityCheck}
            newConstraint={newConstraint}
            setNewConstraint={setNewConstraint}
            handleAddConstraint={handleAddConstraint}
            handleSaveQualityCheck={handleSaveQualityCheck}
            handleRemoveQualityCheck={handleRemoveQualityCheck}
            isConstraintValid={() => {
              const isBetween = ['mustBeBetween', 'mustNotBeBetween'].includes(
                newConstraint.operator
              );
              return isBetween
                ? newConstraint.valueMin.trim() !== '' &&
                    newConstraint.valueMax.trim() !== '' &&
                    !isNaN(Number(newConstraint.valueMin)) &&
                    !isNaN(Number(newConstraint.valueMax))
                : newConstraint.operator !== '' &&
                    newConstraint.value.trim() !== '';
            }}
          />
        </div>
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
