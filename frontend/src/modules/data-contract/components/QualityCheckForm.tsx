import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';

import {
  QUALITY_CHECK_LEVELS,
  QUALITY_CHECK_TYPES,
  QUALITY_CHECK_OPERATORS,
} from '../utils/constants';

import type { QualityCheck, Property, ConstraintValueType } from '../interface';
import {
  SqlEditor,
  SqlEditorError,
  type SqlRules,
} from '../components/SqlEditor';

const BASE_SQL_RULES: SqlRules = {
  dialect: 'PostgreSQL',
  allowMultipleStatements: false,
  allowNonSelect: false,
  allowCTE: true,
  blockKeywords: [
    'INSERT',
    'UPDATE',
    'DELETE',
    'DROP',
    'TRUNCATE',
    'ALTER',
    'CREATE',
    'MERGE',
    'REPLACE',
    'CALL',
    'COPY',
    'GRANT',
    'REVOKE',
    'COMMIT',
    'ROLLBACK',
    'SET',
    'DO',
  ],
  allowPlaceholders: true,
  allowedCurlyPlaceholders: ['table', 'column'],
};

interface QualityChecksProps {
  formData: {
    schema: {
      name: string;
      properties: Property[];
      quality: QualityCheck[];
    };
  };
  newQualityCheck: {
    name: string;
    description: string;
    level: string;
    property?: string;
    type: string;
    query: string;
    constraints: { operator: string; value: ConstraintValueType }[];
  };
  setNewQualityCheck: React.Dispatch<
    React.SetStateAction<{
      name: string;
      description: string;
      level: string;
      property?: string;
      type: string;
      query: string;
      constraints: { operator: string; value: ConstraintValueType }[];
    }>
  >;
  newConstraint: {
    operator: string;
    value: string;
    valueMin: string;
    valueMax: string;
  };
  setNewConstraint: React.Dispatch<
    React.SetStateAction<{
      operator: string;
      value: string;
      valueMin: string;
      valueMax: string;
    }>
  >;
  handleAddConstraint: () => void;
  handleAddQualityCheck: () => void;
  handleRemoveQualityCheck: (
    propertyIndex: number | null,
    qcIndex: number
  ) => void;
  isConstraintValid: () => boolean;
  isQualityCheckValid: () => boolean;
}

const ConstraintPill: React.FC<{ text: string; onRemove: () => void }> = ({
  text,
  onRemove,
}) => (
  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#EBE6E8] text-[11px] text-[#717171]">
    {text}
    <button
      type="button"
      onClick={onRemove}
      className="hover:text-red-600"
      aria-label="Remove constraint"
    >
      <X className="w-3 h-3" />
    </button>
  </span>
);

export const QualityCheckForm = ({
  formData,
  newQualityCheck,
  setNewQualityCheck,
  newConstraint,
  setNewConstraint,
  handleAddConstraint,
  handleAddQualityCheck,
  handleRemoveQualityCheck,
  isConstraintValid,
  isQualityCheckValid,
}: QualityChecksProps) => {
  const { t } = useTranslation();
  const [sqlErrors, setSqlErrors] = useState<SqlEditorError[]>([]);
  const [isAddingQualityCheck, setIsAddingQualityCheck] = useState(false);
  const requiresProperty = /\{column\}/i.test(newQualityCheck.query || '');

  const SQL_RULES = useMemo<SqlRules>(() => {
    const base = { ...BASE_SQL_RULES };
    return newQualityCheck.level === 'Property'
      ? { ...base, requirePlaceholders: ['table', 'column'] }
      : { ...base, requirePlaceholders: ['table'] };
  }, [newQualityCheck.level]);

  const tableName = formData.schema.name;
  const columnNames = useMemo(
    () => formData.schema.properties.map((p) => p.name),
    [formData.schema.properties]
  );

  const canSubmit =
    isQualityCheckValid() &&
    sqlErrors.length === 0 &&
    (!requiresProperty ||
      (newQualityCheck.level === 'Property' && !!newQualityCheck.property));

  const onAddQualityCheck = () => {
    handleAddQualityCheck();
    setIsAddingQualityCheck(false);
  };

  const hasAnyQuality =
    formData.schema.quality.length > 0 ||
    formData.schema.properties.some((p) => (p.quality?.length ?? 0) > 0);

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-[#0B0B0B]">
          {t('dataContract.addDataContract.qualityChecksLabel')}
        </p>
        {!isAddingQualityCheck && (
          <button
            onClick={() => setIsAddingQualityCheck(true)}
            className="flex items-center gap-1.5 h-[30px] px-3 border border-[#56A09A] text-[#56A09A] hover:bg-[#56A09A] hover:text-white rounded-[6px] text-[13px] font-medium transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('dataContract.addDataContract.addQualityCheckButton') ||
              'Add quality check'}
          </button>
        )}
      </div>

      {/* Existing checks list */}
      {hasAnyQuality ? (
        <div className="border border-[#EBE6E8] rounded-[8px] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[#f9fafb]">
              <tr>
                <th className="text-left px-4 py-3 text-[12px] font-medium text-[#717171]">
                  {t('dataContract.addDataContract.qualityCheckNameLabel') ||
                    'Name'}
                </th>
                <th className="text-left px-4 py-3 text-[12px] font-medium text-[#717171] hidden md:table-cell">
                  {t(
                    'dataContract.addDataContract.qualityCheckDescriptionLabel'
                  ) || 'Description'}
                </th>
                <th className="text-left px-4 py-3 text-[12px] font-medium text-[#717171]">
                  {t('dataContract.addDataContract.qualityCheckLevelLabel') ||
                    'Level'}
                </th>
                <th className="px-4 py-3 text-[12px] font-medium text-[#717171] text-center w-16">
                  {t('dataContract.editDataContract.actionsLabel') || 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBE6E8]">
              {formData.schema.quality.map((qc, qcIndex) => (
                <tr key={`object-qc-${qcIndex}`} className="hover:bg-[#f9fafb]">
                  <td className="px-4 py-3 text-[13px] text-[#0B0B0B]">
                    {qc.name}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-[#717171] hidden md:table-cell">
                    {qc.description || '—'}
                  </td>
                  <td className="px-4 py-3 text-[13px] text-[#717171]">
                    {t('dataContract.addDataContract.qualityCheckObjectLabel')}{' '}
                    : {formData.schema.name}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => handleRemoveQualityCheck(null, qcIndex)}
                      className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {formData.schema.properties.flatMap((prop, propIndex) =>
                prop.quality?.map((qc, qcIndex) => (
                  <tr
                    key={`prop-${prop.name}-qc-${qcIndex}`}
                    className="hover:bg-[#f9fafb]"
                  >
                    <td className="px-4 py-3 text-[13px] text-[#0B0B0B]">
                      {qc.name}
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#717171] hidden md:table-cell">
                      {qc.description || '—'}
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#717171]">
                      {t(
                        'dataContract.addDataContract.qualityCheckPropertyLabel'
                      )}{' '}
                      : {prop.name}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() =>
                          handleRemoveQualityCheck(propIndex, qcIndex)
                        }
                        className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-[#717171]">
          {t('dataContract.addDataContract.noQualityChecksAdded') ||
            'No quality checks added yet.'}
        </p>
      )}

      {/* Add new quality check form */}
      {isAddingQualityCheck && (
        <div className="border border-[#EBE6E8] rounded-[8px] p-5 space-y-4 bg-white">
          {/* Check Name */}
          <div>
            <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1">
              {t('dataContract.addDataContract.qualityCheckNameLabel')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={newQualityCheck.name}
              onChange={(e) =>
                setNewQualityCheck({ ...newQualityCheck, name: e.target.value })
              }
              placeholder={
                t('dataContract.addDataContract.qualityCheckNameLabel') || ''
              }
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1">
              {t('dataContract.addDataContract.qualityCheckDescriptionLabel') ||
                'Description'}{' '}
              <span className="text-red-500">*</span>
            </label>
            <textarea
              value={newQualityCheck.description}
              onChange={(e) =>
                setNewQualityCheck({
                  ...newQualityCheck,
                  description: e.target.value,
                })
              }
              rows={2}
              placeholder={
                t(
                  'dataContract.addDataContract.qualityCheckDescriptionPlaceholder'
                ) || 'Short explanation of what this SQL check enforces'
              }
              className="w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors resize-none"
            />
          </div>

          {/* Level + Type row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Level */}
            <div>
              <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1">
                {t('dataContract.addDataContract.qualityCheckLevelLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <select
                value={newQualityCheck.level}
                onChange={(e) =>
                  setNewQualityCheck({
                    ...newQualityCheck,
                    level: e.target.value,
                    property:
                      e.target.value === 'Object'
                        ? ''
                        : newQualityCheck.property,
                  })
                }
                className="w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
              >
                <option value="">
                  {t(
                    'dataContract.addDataContract.qualityCheckSelectLevelLabel'
                  ) || 'Select level...'}
                </option>
                {QUALITY_CHECK_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            </div>

            {/* Type */}
            <div>
              <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1">
                {t('dataContract.addDataContract.qualityCheckTypeLabel') ||
                  'Type'}{' '}
                <span className="text-red-500">*</span>
              </label>
              <select
                value={newQualityCheck.type}
                onChange={(e) =>
                  setNewQualityCheck({
                    ...newQualityCheck,
                    type: e.target.value,
                  })
                }
                className="w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
              >
                {QUALITY_CHECK_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Property picker (only when level = Property) */}
          {newQualityCheck.level === 'Property' && (
            <div>
              <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1">
                {t('dataContract.addDataContract.qualityCheckPropertyLabel')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <select
                value={newQualityCheck.property || ''}
                onChange={(e) =>
                  setNewQualityCheck({
                    ...newQualityCheck,
                    property: e.target.value,
                  })
                }
                className="w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
              >
                <option value="">
                  {t(
                    'dataContract.addDataContract.qualityCheckSelectPropertyLabel'
                  )}
                </option>
                {formData.schema.properties.map((prop) => (
                  <option key={prop.name} value={prop.name}>
                    {prop.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* SQL Query */}
          <div>
            <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1">
              {t('dataContract.addDataContract.qualityCheckQueryLabel')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <SqlEditor
              value={newQualityCheck.query}
              onChange={(v) =>
                setNewQualityCheck({ ...newQualityCheck, query: v })
              }
              onErrorsChange={setSqlErrors}
              rules={SQL_RULES}
              height="80px"
              placeholder={t(
                'dataContract.addDataContract.qualityCheckQueryPlaceholder'
              )}
              showHelp
              schema={{ tableName, columnNames }}
              autoPlaceholder={{
                tableName,
                columnName:
                  newQualityCheck.level === 'Property'
                    ? newQualityCheck.property
                    : undefined,
              }}
            />
            {requiresProperty && newQualityCheck.level !== 'Property' && (
              <div className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                {t(
                  'dataContract.addDataContract.columnPlaceholderRequiresProperty'
                )}
              </div>
            )}
            {requiresProperty &&
              newQualityCheck.level === 'Property' &&
              !newQualityCheck.property && (
                <div className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                  {t(
                    'dataContract.addDataContract.columnPlaceholderPickProperty'
                  )}
                </div>
              )}
          </div>

          {/* Constraints */}
          <div className="space-y-2">
            <label className="block text-[13px] font-medium text-[#0B0B0B]">
              {t('dataContract.addDataContract.qualityCheckConstraintsLabel')}
            </label>
            <div className="flex flex-wrap gap-2 items-end">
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
                className="h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
              >
                <option value="">
                  {t(
                    'dataContract.addDataContract.constraintSelectOperatorLabel'
                  )}
                </option>
                {QUALITY_CHECK_OPERATORS.map((op) => (
                  <option key={op} value={op}>
                    {op}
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
                    className="h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors w-28"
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
                    className="h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors w-28"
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
                  className="h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors w-40"
                />
              )}

              <button
                onClick={handleAddConstraint}
                disabled={!isConstraintValid()}
                className="h-[34px] px-4 bg-[#56A09A] hover:bg-[#4a908a] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
              >
                {t('dataContract.addDataContract.addConstraintButton') || 'Add'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2 mt-1">
              {newQualityCheck.constraints.length > 0 ? (
                newQualityCheck.constraints.map((c, index) => (
                  <ConstraintPill
                    key={index}
                    text={`${c.operator}: ${JSON.stringify(c.value)}`}
                    onRemove={() =>
                      setNewQualityCheck({
                        ...newQualityCheck,
                        constraints: newQualityCheck.constraints.filter(
                          (_, i) => i !== index
                        ),
                      })
                    }
                  />
                ))
              ) : (
                <p className="text-xs text-gray-500">
                  {t('dataContract.addDataContract.noConstraintsAdded')}
                </p>
              )}
            </div>
          </div>

          {/* Form actions */}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsAddingQualityCheck(false)}
              className="h-[34px] px-4 border border-[#EBE6E8] hover:bg-gray-50 text-[#717171] rounded-[6px] text-[13px] font-medium transition-colors"
            >
              {t('dataContract.editDataContract.cancelButton')}
            </button>
            <button
              onClick={onAddQualityCheck}
              disabled={!canSubmit}
              className="h-[34px] px-4 bg-[#56A09A] hover:bg-[#4a908a] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
            >
              {t('dataContract.addDataContract.addQualityCheckButton')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
