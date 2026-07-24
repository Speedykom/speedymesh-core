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
import { X, Edit3, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';

import type {
  Property,
  QualityCheck,
  TransformedDataContract,
  ConstraintValueType,
  YamlSchema,
} from '../interface';

import { QUALITY_CHECK_OPERATORS } from '../utils/constants';
import { transformToYamlFormat, parseConstraintValue } from '../utils/helpers';

import { BasicInfoForm } from '../components/BasicInfoForm';
import { SchemaForm } from '../components/SchemaForm';
import { DummyDataTableForm } from '../components/DummyDataTableForm';
import { QualityCheckForm } from '../components/QualityCheckForm';

interface EditDataContractProps {
  panelState: boolean;
  closePanel: () => void;
  refetch: () => void;
}

export const EditDataContract = ({
  panelState,
  closePanel,
  refetch,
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

  // Quality checks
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

  const handleAddProperty = () => {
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
    setIsAddingProperty(false);
  };

  const handleDummyDataChange = (
    rowIndex: number,
    fieldName: string,
    value: any
  ) => {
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
    if (dummyRows.length < 10) setDummyRows([...dummyRows, {}]);
  };
  const removeDummyRow = (index: number) => {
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

  const handleAddQualityCheck = () => {
    const qc: QualityCheck = {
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
            return { operator: c.operator, value: c.value };
          }
          return {
            operator: c.operator,
            value: parseConstraintValue(c.operator, c.value),
          };
        }),
      }),
    };

    setFormData((prev) => {
      if (newQualityCheck.level === 'Object') {
        return {
          ...prev,
          schema: { ...prev.schema, quality: [...prev.schema.quality, qc] },
        };
      }
      const updatedProps = prev.schema.properties.map((p) =>
        p.name === newQualityCheck.property
          ? { ...p, quality: [...(p.quality || []), qc] }
          : p
      );
      return { ...prev, schema: { ...prev.schema, properties: updatedProps } };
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

      toast.success(t('dataContract.editDataContract.successMessage'));
      refetch();
      closePanel();
    } catch (err) {
      toast.error(t('dataContract.editDataContract.errorMessage'));
    }
  };

  // Load existing contract data
  useEffect(() => {
    if (!contractData) return;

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
              contractData.schema.properties?.map((property: Property) => ({
                name: property.name,
                logicalType: property.logicalType,
                constraints: Object.keys(property)
                  .filter(
                    (k) =>
                      k !== 'name' && k !== 'logicalType' && k !== 'quality'
                  )
                  .map((k) =>
                    k
                      .replace(/([A-Z])/g, ' $1')
                      .toUpperCase()
                      .trim()
                  ),
                quality: property.quality?.map((qc: QualityCheck) => ({
                  name: qc.name,
                  description: qc.description,
                  level: 'Property',
                  property: property.name,
                  type: qc.type?.toUpperCase?.() || 'SQL',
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
              contractData.schema.quality?.map((qc: QualityCheck) => ({
                name: qc.name,
                description: qc.description,
                level: 'Object',
                type: qc.type?.toUpperCase?.() || 'SQL',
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
  }, [contractData]);

  if (!panelState) return null;

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4">
        <div className="bg-white rounded-lg p-6 flex items-center gap-3">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
          <span className="text-lg font-medium">
            {t('dataContract.loading')}
          </span>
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

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-gray-200 bg-gradient-to-r from-primary/5 to-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Edit3 className="w-5 h-5 text-primary" />
            <h2 className="text-lg sm:text-xl font-semibold text-gray-900">
              {t('dataContract.editDataContract.drawerTitle')}
            </h2>
          </div>
          <button
            onClick={closePanel}
            className="p-2 hover:bg-gray-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-8">
          {/* Basic Info */}
          <BasicInfoForm
            formData={{
              name: formData.name,
              description: formData.description,
              status: formData.status,
            }}
            onChangeName={(v) => handleInputChange('name', v)}
            onChangeStatus={(v) => handleInputChange('status', v)}
            onChangeDescription={(k, v) => handleDescriptionChange(k, v)}
            readOnlyName
          />

          {/* Schema */}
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
          />

          {/* Dummy data — reuse DummyDataTable */}
          {formData.schema.properties.length > 0 && (
            <DummyDataTableForm
              dummyRows={dummyRows}
              formData={{ schema: { properties: formData.schema.properties } }}
              dummyDataErrors={dummyDataErrors}
              handleDummyDataChange={handleDummyDataChange}
              addDummyRow={addDummyRow}
              removeDummyRow={removeDummyRow}
            />
          )}

          {/* Quality checks — reuse QualityCheckForm */}
          <QualityCheckForm
            formData={formData}
            newQualityCheck={newQualityCheck}
            setNewQualityCheck={setNewQualityCheck}
            newConstraint={newConstraint}
            setNewConstraint={setNewConstraint}
            handleAddConstraint={handleAddConstraint}
            handleAddQualityCheck={handleAddQualityCheck}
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
            isQualityCheckValid={isQualityCheckValid}
          />
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-gray-200 bg-gradient-to-r from-primary/5 to-white flex items-center justify-end gap-3">
          <button
            onClick={closePanel}
            className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
          >
            <X className="w-4 h-4 inline mr-2" />
            {t('dataContract.editDataContract.cancelButton')}
          </button>
          <button
            onClick={handleSubmit(handleSave)}
            disabled={!isFormValid()}
            className={`px-6 py-2 rounded-lg text-white ${isFormValid() ? 'bg-primary hover:bg-primary/90' : 'bg-gray-300 cursor-not-allowed'}`}
          >
            {isFormValid() ? (
              <CheckCircle className="w-4 h-4 inline mr-2" />
            ) : (
              <AlertCircle className="w-4 h-4 inline mr-2" />
            )}
            {t('dataContract.editDataContract.saveButton')}
          </button>
        </div>
      </div>
    </div>
  );
};
