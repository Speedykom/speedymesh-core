import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Shield, Check, Trash2, Plus, X } from 'lucide-react';
import {
  Button,
  Table,
  TableHead,
  TableRow,
  TableHeaderCell,
  TableBody,
  TableCell,
} from '@tremor/react';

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

const ConstraintPill: React.FC<{
  text: string;
  onRemove: () => void;
}> = ({ text, onRemove }) => (
  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-gray-100 border border-gray-200 text-xs">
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
  const requiresProperty = /\{column\}/i.test(newQualityCheck.query || '');

  const [isAddingQualityCheck, setIsAddingQualityCheck] = useState(false);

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
    <div className="max-w-7xl mx-auto">
      <motion.div
        className="bg-gradient-to-br from-white to-yellow-50 border border-yellow-200 rounded-xl p-4 sm:p-5 shadow-sm"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1 }}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <Shield className="w-4 h-4 text-yellow-700" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.qualityChecksLabel')}
            </h3>
          </div>

          {!isAddingQualityCheck && (
            <motion.button
              onClick={() => setIsAddingQualityCheck(true)}
              className="flex items-center gap-2 px-3 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors text-sm"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.98 }}
            >
              <Plus className="w-4 h-4" />
              {t('dataContract.addDataContract.addQualityCheckButton') ||
                'Add quality check'}
            </motion.button>
          )}
        </div>

        {/* Quality Checks Table */}
        <div className="mb-6">
          {hasAnyQuality ? (
            <Table className="min-w-full divide-y divide-gray-200 border border-gray-300">
              <TableHead className="bg-gray-50">
                <TableRow>
                  <TableHeaderCell className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('dataContract.addDataContract.qualityCheckNameLabel') ||
                      'Name'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider hidden md:table-cell">
                    {t(
                      'dataContract.addDataContract.qualityCheckDescriptionLabel'
                    ) || 'Description'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('dataContract.addDataContract.qualityCheckLevelLabel') ||
                      'Level'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider hidden lg:table-cell">
                    {t('dataContract.addDataContract.qualityCheckQueryLabel') ||
                      'Query'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider hidden lg:table-cell">
                    {t(
                      'dataContract.addDataContract.qualityCheckConstraintsLabel'
                    ) || 'Constraints'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('dataContract.editDataContract.actionsLabel') ||
                      'Action'}
                  </TableHeaderCell>
                </TableRow>
              </TableHead>

              <TableBody className="bg-white divide-y divide-gray-200">
                {/* Object-level quality checks */}
                {formData.schema.quality.map((qc, qcIndex) => (
                  <TableRow key={`object-qc-${qcIndex}`}>
                    <TableCell className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                      {qc.name}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-sm text-gray-900 hidden md:table-cell">
                      {qc.description || '—'}
                    </TableCell>
                    <TableCell className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                      {t(
                        'dataContract.addDataContract.qualityCheckObjectLabel'
                      )}{' '}
                      : {formData.schema.name}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-xs text-gray-700 hidden lg:table-cell max-w-[280px] truncate">
                      {qc.query}
                    </TableCell>
                    <TableCell className="px-4 py-3 whitespace-nowrap text-xs text-gray-700 hidden lg:table-cell">
                      {qc.constraints?.map((c, i) => (
                        <span
                          key={i}
                          className="inline-block mr-1"
                        >{`${c.operator}: ${JSON.stringify(c.value)}`}</span>
                      ))}
                    </TableCell>
                    <TableCell className="px-4 py-3 whitespace-nowrap">
                      <Button
                        size="sm"
                        onClick={() => handleRemoveQualityCheck(null, qcIndex)}
                      >
                        {t('dataContract.editDataContract.deleteButton') ||
                          'Delete'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}

                {/* Property-level quality checks */}
                {formData.schema.properties.flatMap((prop, index) =>
                  prop.quality?.map((qc, qcIndex) => (
                    <TableRow
                      key={`property-${prop.name}-${index}-qc-${qcIndex}`}
                    >
                      <TableCell className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                        {qc.name}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-sm text-gray-900 hidden md:table-cell">
                        {qc.description || '—'}
                      </TableCell>
                      <TableCell className="px-4 py-3 whitespace-nowrap text-sm text-gray-900">
                        {t(
                          'dataContract.addDataContract.qualityCheckPropertyLabel'
                        )}{' '}
                        : {prop.name}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs text-gray-700 hidden lg:table-cell max-w-[280px] truncate">
                        {qc.query}
                      </TableCell>
                      <TableCell className="px-4 py-3 whitespace-nowrap text-xs text-gray-700 hidden lg:table-cell">
                        {qc.constraints?.map((c, i) => (
                          <span
                            key={i}
                            className="inline-block mr-1"
                          >{`${c.operator}: ${JSON.stringify(c.value)}`}</span>
                        ))}
                      </TableCell>
                      <TableCell className="px-4 py-3 whitespace-nowrap">
                        <Button
                          size="sm"
                          onClick={() =>
                            handleRemoveQualityCheck(index, qcIndex)
                          }
                        >
                          {t('dataContract.editDataContract.deleteButton') ||
                            'Delete'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <div className="border border-dashed border-gray-300 bg-gray-50 rounded-lg p-4 text-sm text-gray-700">
              {t('dataContract.addDataContract.noQualityChecksAdded') ||
                'No quality checks added yet.'}{' '}
            </div>
          )}
        </div>

        {/* Add New Quality Check Form */}
        {isAddingQualityCheck && (
          <div className="bg-gray-50 rounded-lg p-4 sm:p-5 border border-gray-200">
            <div className="space-y-5">
              {/* BASICS */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t('dataContract.addDataContract.qualityCheckNameLabel')} *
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
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t('dataContract.addDataContract.qualityCheckLevelLabel')} *
                  </label>
                  <div className="flex gap-2">
                    {QUALITY_CHECK_LEVELS.map((level) => (
                      <button
                        key={level}
                        type="button"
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
                        className={`flex-1 px-3 py-2 rounded-lg border text-xs ${
                          newQualityCheck.level === level
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-gray-200 hover:border-gray-300 bg-white'
                        }`}
                      >
                        {level}
                      </button>
                    ))}
                  </div>
                </div>

                {newQualityCheck.level === 'Property' && (
                  <div className="md:col-span-4">
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      {t(
                        'dataContract.addDataContract.qualityCheckPropertyLabel'
                      )}{' '}
                      *
                    </label>
                    <select
                      value={newQualityCheck.property || ''}
                      onChange={(e) =>
                        setNewQualityCheck({
                          ...newQualityCheck,
                          property: e.target.value,
                        })
                      }
                      required={requiresProperty}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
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

                <div className="md:col-span-12">
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t(
                      'dataContract.addDataContract.qualityCheckDescriptionLabel'
                    ) || 'Description'}{' '}
                    *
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
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                  />
                </div>

                <div className="md:col-span-12">
                  <label className="block text-xs font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.qualityCheckTypeLabel') ||
                      'Type'}{' '}
                    *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {QUALITY_CHECK_TYPES.map((type) => {
                      const TypeIcon = type.icon;
                      const active = newQualityCheck.type === type.value;
                      return (
                        <button
                          key={type.value}
                          type="button"
                          onClick={() =>
                            setNewQualityCheck({
                              ...newQualityCheck,
                              type: type.value,
                            })
                          }
                          className={`flex items-center gap-2 p-2 rounded-lg border text-xs ${
                            active
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-gray-200 hover:border-gray-300 bg-white'
                          }`}
                        >
                          <span
                            className={`p-1 rounded ${type.color} text-white`}
                          >
                            <TypeIcon className="w-3 h-3" />
                          </span>
                          <span className="font-medium">{type.label}</span>
                          {active && <Check className="w-3 h-3 ml-auto" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Query field */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-gray-700">
                  {t('dataContract.addDataContract.qualityCheckQueryLabel')} *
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
                  <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                    {t(
                      'dataContract.addDataContract.columnPlaceholderRequiresProperty'
                    )}
                  </div>
                )}
                {requiresProperty &&
                  newQualityCheck.level === 'Property' &&
                  !newQualityCheck.property && (
                    <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                      {t(
                        'dataContract.addDataContract.columnPlaceholderPickProperty'
                      )}
                    </div>
                  )}
              </div>

              {/* CONSTRAINTS */}
              <div className="space-y-3">
                <label className="block text-xs font-medium text-gray-700">
                  {t(
                    'dataContract.addDataContract.qualityCheckConstraintsLabel'
                  )}{' '}
                  *
                </label>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                  {/* Operator */}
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
                    className="md:col-span-4 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                  >
                    <option value="">
                      {t(
                        'dataContract.addDataContract.constraintSelectOperatorLabel'
                      )}
                    </option>
                    {QUALITY_CHECK_OPERATORS.map((operator) => (
                      <option key={operator} value={operator}>
                        {operator}
                      </option>
                    ))}
                  </select>

                  {/* Values */}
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
                        className="md:col-span-3 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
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
                        className="md:col-span-3 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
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
                      className="md:col-span-6 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                    />
                  )}

                  <div className="md:col-span-2 flex md:justify-end">
                    <button
                      onClick={handleAddConstraint}
                      disabled={!isConstraintValid()}
                      className="w-full md:w-auto px-3 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                    >
                      {t('dataContract.addDataContract.addConstraintButton') ||
                        'Add'}
                    </button>
                  </div>
                </div>

                {/* Constraints list */}
                <div className="flex flex-wrap gap-2">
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

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddingQualityCheck(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-sm"
                >
                  <X className="w-4 h-4 inline-block mr-1" />
                  {t('dataContract.editDataContract.cancelButton')}
                </button>

                <button
                  onClick={onAddQualityCheck}
                  disabled={!canSubmit}
                  className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                >
                  {t('dataContract.addDataContract.addQualityCheckButton')}
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
