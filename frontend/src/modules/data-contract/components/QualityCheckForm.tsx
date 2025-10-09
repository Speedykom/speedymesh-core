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

  // NEW: local UI state to show/hide the add form
  const [isAddingQualityCheck, setIsAddingQualityCheck] = useState(false);

  // Compute rules dynamically: for Property-level, recommend/require {column}; for Object-level keep neutral
  const SQL_RULES = useMemo<SqlRules>(() => {
    const base = { ...BASE_SQL_RULES };
    if (newQualityCheck.level === 'Property') {
      return { ...base, requireOneOfPlaceholders: ['column'] };
    }
    return { ...base, requireOneOfPlaceholders: [] };
  }, [newQualityCheck.level]);

  // Schema info for completions only (we still keep {table}/{column} in the query string)
  const tableName = formData.schema.name;
  const columnNames = useMemo(
    () => formData.schema.properties.map((p) => p.name),
    [formData.schema.properties]
  );

  // Gate the submit on editor errors too
  const canSubmit =
    isQualityCheckValid() &&
    sqlErrors.length === 0 &&
    (!requiresProperty ||
      (newQualityCheck.level === 'Property' && !!newQualityCheck.property));

  // Close form after successful add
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
              <Shield className="w-4 h-4 text-yellow-600" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.qualityChecksLabel')}
            </h3>
          </div>

          {!isAddingQualityCheck && (
            <motion.button
              onClick={() => setIsAddingQualityCheck(true)}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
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
                  <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('dataContract.addDataContract.qualityCheckNameLabel') ||
                      'Name'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t(
                      'dataContract.addDataContract.qualityCheckDescriptionLabel'
                    ) || 'Description'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('dataContract.addDataContract.qualityCheckLevelLabel') ||
                      'Level'}
                  </TableHeaderCell>
                  <TableHeaderCell className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    {t('dataContract.addDataContract.qualityCheckQueryLabel') ||
                      'Query'}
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
                {/* Object-level quality checks */}
                {formData.schema.quality.map((qc, qcIndex) => (
                  <TableRow key={`object-qc-${qcIndex}`}>
                    <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {qc.name}
                    </TableCell>
                    <TableCell className="px-6 py-4 text-sm text-gray-900">
                      {qc.description || '—'}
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
                          (c) => `${c.operator}: ${JSON.stringify(c.value)}`
                        )
                        .join(', ')}
                    </TableCell>
                    <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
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
                      <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                        {qc.name}
                      </TableCell>
                      <TableCell className="px-6 py-4 text-sm text-gray-900">
                        {qc.description || '—'}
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
                            (c) => `${c.operator}: ${JSON.stringify(c.value)}`
                          )
                          .join(', ')}
                      </TableCell>
                      <TableCell className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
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
            <div className="border border-dashed border-yellow-300 bg-yellow-50/50 rounded-lg p-6 text-sm text-yellow-800">
              {t('dataContract.addDataContract.noQualityChecksAdded') ||
                'No quality checks added yet.'}{' '}
            </div>
          )}
        </div>

        {/* Add New Quality Check Form */}
        {isAddingQualityCheck && (
          <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-lg p-4 sm:p-5 border-2 border-dashed border-primary/30">
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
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
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                  />
                </div>

                {/* Description field */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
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
                    rows={3}
                    required
                    placeholder={
                      t(
                        'dataContract.addDataContract.qualityCheckDescriptionPlaceholder'
                      ) ||
                      'Short human-friendly explanation of what this SQL check enforces'
                    }
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all resize-none text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.qualityCheckLevelLabel')} *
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
                      className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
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

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.qualityCheckTypeLabel') ||
                      'Type'}{' '}
                    *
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
                  {t('dataContract.addDataContract.qualityCheckQueryLabel')} *
                </label>
                <SqlEditor
                  value={newQualityCheck.query}
                  onChange={(v) =>
                    setNewQualityCheck({ ...newQualityCheck, query: v })
                  }
                  onErrorsChange={setSqlErrors}
                  rules={SQL_RULES}
                  height="260px"
                  placeholder={t(
                    'dataContract.addDataContract.qualityCheckQueryPlaceholder'
                  )}
                  showHelp
                  // schema-aware suggestions for columns/tables while keeping placeholders in the query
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
                  <div className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                    {t(
                      'dataContract.addDataContract.columnPlaceholderRequiresProperty'
                    )}
                  </div>
                )}
                {requiresProperty &&
                  newQualityCheck.level === 'Property' &&
                  !newQualityCheck.property && (
                    <div className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                      {t(
                        'dataContract.addDataContract.columnPlaceholderPickProperty'
                      )}
                    </div>
                  )}
              </div>

              {/* Constraints section */}
              <div className="space-y-4">
                <label className="block text-sm font-medium text-gray-700">
                  {t(
                    'dataContract.addDataContract.qualityCheckConstraintsLabel'
                  )}{' '}
                  *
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
                    required={requiresProperty}
                    className="sm:col-span-3 px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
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
                    {t('dataContract.addDataContract.addConstraintButton')}
                  </button>
                </div>

                {/* Constraints list */}
                <div className="mt-4 bg-white rounded-lg p-4 border border-gray-200">
                  <h4 className="text-sm font-medium text-gray-700 mb-2">
                    {t('dataContract.addDataContract.currentConstraintsLabel')}
                  </h4>
                  {newQualityCheck.constraints.length > 0 ? (
                    <ul className="space-y-2">
                      {newQualityCheck.constraints.map((constraint, index) => (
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
                                constraints: newQualityCheck.constraints.filter(
                                  (_, i) => i !== index
                                ),
                              })
                            }
                            className="text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-gray-500">
                      {t('dataContract.addDataContract.noConstraintsAdded')}
                    </p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setIsAddingQualityCheck(false)}
                  className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  <X className="w-4 h-4 inline-block mr-1" />
                  {t('dataContract.editDataContract.cancelButton')}
                </button>

                <button
                  onClick={onAddQualityCheck}
                  disabled={!canSubmit}
                  className="px-6 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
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
