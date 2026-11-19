import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Edit3, Plus, X } from 'lucide-react';

import {
  QUALITY_CHECK_LEVELS,
  QUALITY_CHECK_TYPES,
  QUALITY_CHECK_OPERATORS,
} from '../utils/constants';
import type {
  Property,
  QualityCheck,
  QualityCheckDraft,
  QualityCheckTarget,
  QualityRuleTemplate,
} from '../interface';
import {
  buildQualityCheck,
  createEmptyQualityCheckDraft,
  getQualityCustomProperty,
  isQualityCheckDraftValid,
  qualityCheckToDraft,
  TEMPLATE_PROPERTY,
} from '../utils/quality-templates';
import {
  SqlEditor,
  SqlEditorError,
  type SqlRules,
} from '../components/SqlEditor';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';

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
  newQualityCheck: QualityCheckDraft;
  setNewQualityCheck: React.Dispatch<React.SetStateAction<QualityCheckDraft>>;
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
  handleSaveQualityCheck: (
    qualityCheck: QualityCheck,
    target: QualityCheckTarget | null
  ) => void;
  handleRemoveQualityCheck: (
    propertyIndex: number | null,
    qualityIndex: number
  ) => void;
  isConstraintValid: () => boolean;
}

const ConstraintPill = ({
  text,
  onRemove,
}: {
  text: string;
  onRemove: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-hairline text-[11px] text-muted">
      {text}
      <button
        type="button"
        onClick={onRemove}
        className="hover:text-red-600"
        aria-label={t('shared.removeConstraint')}
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  );
};

export const QualityCheckForm = ({
  formData,
  newQualityCheck,
  setNewQualityCheck,
  newConstraint,
  setNewConstraint,
  handleAddConstraint,
  handleSaveQualityCheck,
  handleRemoveQualityCheck,
  isConstraintValid,
}: QualityChecksProps) => {
  const { t } = useTranslation();
  const [sqlErrors, setSqlErrors] = useState<SqlEditorError[]>([]);
  const [formError, setFormError] = useState('');
  const [isAddingQualityCheck, setIsAddingQualityCheck] = useState(false);
  const [editingTarget, setEditingTarget] = useState<QualityCheckTarget | null>(
    null
  );
  const isAdvanced = newQualityCheck.template === 'advanced-sql';
  const requiresProperty = /\{column\}/i.test(newQualityCheck.query || '');

  const sqlRules = useMemo<SqlRules>(() => {
    const base = { ...BASE_SQL_RULES };
    return newQualityCheck.level === 'Property'
      ? { ...base, requirePlaceholders: ['table', 'column'] }
      : { ...base, requirePlaceholders: ['table'] };
  }, [newQualityCheck.level]);

  const tableName = formData.schema.name;
  const columnNames = useMemo(
    () => formData.schema.properties.map((property) => property.name),
    [formData.schema.properties]
  );
  const propertyOptions = useMemo(
    () =>
      formData.schema.properties
        .filter(
          (property) =>
            newQualityCheck.template !== 'freshness' ||
            ['timestamp', 'datetime'].includes(
              property.logicalType.toLowerCase()
            )
        )
        .map((property) => ({
          value: property.name,
          label: property.name,
        })),
    [formData.schema.properties, newQualityCheck.template]
  );
  const selectedPropertyLogicalType = useMemo(
    () =>
      formData.schema.properties.find(
        (property) => property.name === newQualityCheck.property
      )?.logicalType,
    [formData.schema.properties, newQualityCheck.property]
  );

  const templateOptions = useMemo(
    () =>
      (
        [
          'not-null-ratio',
          'unique',
          'range',
          'allowed-values',
          'freshness',
          'row-count',
          'advanced-sql',
        ] as QualityRuleTemplate[]
      ).map((template) => ({
        value: template,
        label: t(
          `dataContract.addDataContract.qualityTemplates.${template}.label`
        ),
      })),
    [t]
  );

  const generatedPreview = useMemo(() => {
    if (isAdvanced || !isQualityCheckDraftValid(newQualityCheck)) return null;
    try {
      return buildQualityCheck(
        newQualityCheck,
        '00000000-0000-4000-8000-000000000000',
        selectedPropertyLogicalType
      );
    } catch {
      return null;
    }
  }, [isAdvanced, newQualityCheck, selectedPropertyLogicalType]);

  const canSubmit =
    isQualityCheckDraftValid(newQualityCheck) &&
    (!isAdvanced || sqlErrors.length === 0) &&
    (!isAdvanced ||
      !requiresProperty ||
      (newQualityCheck.level === 'Property' && !!newQualityCheck.property));

  const resetEditor = () => {
    setNewQualityCheck(createEmptyQualityCheckDraft());
    setNewConstraint({
      operator: '',
      value: '',
      valueMin: '',
      valueMax: '',
    });
    setSqlErrors([]);
    setFormError('');
    setEditingTarget(null);
    setIsAddingQualityCheck(false);
  };

  const saveQualityCheck = () => {
    try {
      handleSaveQualityCheck(
        buildQualityCheck(
          newQualityCheck,
          undefined,
          selectedPropertyLogicalType
        ),
        editingTarget
      );
      resetEditor();
    } catch {
      setFormError(t('dataContract.addDataContract.qualityGenerationError'));
    }
  };

  const editQualityCheck = (
    check: QualityCheck,
    target: QualityCheckTarget,
    level: 'Object' | 'Property',
    property?: string
  ) => {
    setNewQualityCheck(qualityCheckToDraft(check, level, property));
    setEditingTarget(target);
    setFormError('');
    setSqlErrors([]);
    setIsAddingQualityCheck(true);
  };

  const hasAnyQuality =
    formData.schema.quality.length > 0 ||
    formData.schema.properties.some(
      (property) => (property.quality?.length ?? 0) > 0
    );

  const qualityRow = (
    check: QualityCheck,
    target: QualityCheckTarget,
    level: 'Object' | 'Property',
    property?: string
  ) => {
    const template = getQualityCustomProperty(
      check.customProperties,
      TEMPLATE_PROPERTY
    );
    return (
      <tr
        key={`${level}-${property ?? formData.schema.name}-${target.qualityIndex}`}
        className="hover:bg-gray-50"
        data-testid="dc-quality-row"
      >
        <td className="px-4 py-3 text-[13px] text-ink">
          <span className="block">{check.name}</span>
          {template && (
            <span className="text-[11px] text-muted">
              {t(
                `dataContract.addDataContract.qualityTemplates.${String(template)}.label`
              )}
            </span>
          )}
        </td>
        <td className="px-4 py-3 text-[13px] text-muted hidden md:table-cell">
          {check.description || '—'}
        </td>
        <td className="px-4 py-3 text-[13px] text-muted">
          {level === 'Object'
            ? t('dataContract.addDataContract.qualityCheckObjectLabel')
            : t('dataContract.addDataContract.qualityCheckPropertyLabel')}{' '}
          : {property ?? formData.schema.name}
        </td>
        <td className="px-4 py-3">
          <div className="flex justify-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              icon={Edit3}
              aria-label={t('buttons.edit')}
              data-testid="dc-quality-edit"
              onClick={() => editQualityCheck(check, target, level, property)}
            />
            <Button
              variant="ghost-danger"
              size="sm"
              icon={X}
              aria-label={t('buttons.delete')}
              onClick={() =>
                handleRemoveQualityCheck(
                  target.propertyIndex,
                  target.qualityIndex
                )
              }
            />
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink">
          {t('dataContract.addDataContract.qualityChecksLabel')}
        </p>
        {!isAddingQualityCheck && (
          <Button
            variant="secondary"
            size="sm"
            icon={Plus}
            data-testid="dc-quality-add"
            onClick={() => setIsAddingQualityCheck(true)}
          >
            {t('dataContract.addDataContract.addQualityCheckButton')}
          </Button>
        )}
      </div>

      {hasAnyQuality ? (
        <div className="border border-hairline rounded-[8px] overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left px-4 py-3 text-[12px] font-medium text-muted">
                  {t('dataContract.addDataContract.qualityCheckNameLabel')}
                </th>
                <th className="text-left px-4 py-3 text-[12px] font-medium text-muted hidden md:table-cell">
                  {t(
                    'dataContract.addDataContract.qualityCheckDescriptionLabel'
                  )}
                </th>
                <th className="text-left px-4 py-3 text-[12px] font-medium text-muted">
                  {t('dataContract.addDataContract.qualityCheckLevelLabel')}
                </th>
                <th className="px-4 py-3 text-[12px] font-medium text-muted text-center w-24">
                  {t('dataContract.editDataContract.actionsLabel')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {formData.schema.quality.map((check, qualityIndex) =>
                qualityRow(
                  check,
                  { propertyIndex: null, qualityIndex },
                  'Object'
                )
              )}
              {formData.schema.properties.flatMap((property, propertyIndex) =>
                (property.quality ?? []).map((check, qualityIndex) =>
                  qualityRow(
                    check,
                    { propertyIndex, qualityIndex },
                    'Property',
                    property.name
                  )
                )
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[13px] text-muted">
          {t('dataContract.addDataContract.noQualityChecksAdded')}
        </p>
      )}

      {isAddingQualityCheck && (
        <div
          className="border border-hairline rounded-[8px] p-5 space-y-4 bg-white"
          data-testid="dc-quality-form"
        >
          <div>
            <label className="block text-[13px] font-medium text-ink mb-1">
              {t('dataContract.addDataContract.qualityTemplateLabel')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <Dropdown
              options={templateOptions}
              value={newQualityCheck.template}
              disabled={editingTarget !== null}
              data-testid="dc-quality-template"
              onChange={(template) => {
                setSqlErrors([]);
                setNewQualityCheck((current) => ({
                  ...current,
                  template,
                  level:
                    template === 'row-count'
                      ? 'Object'
                      : template === 'advanced-sql'
                        ? current.level
                        : 'Property',
                  property:
                    template === 'row-count' ||
                    (template === 'freshness' &&
                      !formData.schema.properties.some(
                        (property) =>
                          property.name === current.property &&
                          ['timestamp', 'datetime'].includes(
                            property.logicalType.toLowerCase()
                          )
                      ))
                      ? ''
                      : current.property,
                }));
              }}
            />
            <p className="text-xs text-muted mt-1.5">
              {t(
                `dataContract.addDataContract.qualityTemplates.${newQualityCheck.template}.description`
              )}
            </p>
          </div>

          <Input
            type="text"
            label={t('dataContract.addDataContract.qualityCheckNameLabel')}
            required
            value={newQualityCheck.name}
            data-testid="dc-quality-name"
            onChange={(event) =>
              setNewQualityCheck((current) => ({
                ...current,
                name: event.target.value,
              }))
            }
          />

          <Textarea
            label={t(
              'dataContract.addDataContract.qualityCheckDescriptionLabel'
            )}
            required
            value={newQualityCheck.description}
            data-testid="dc-quality-description"
            onChange={(event) =>
              setNewQualityCheck((current) => ({
                ...current,
                description: event.target.value,
              }))
            }
            rows={2}
            placeholder={t(
              'dataContract.addDataContract.qualityCheckDescriptionPlaceholder'
            )}
          />

          {isAdvanced && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-ink mb-1">
                  {t('dataContract.addDataContract.qualityCheckLevelLabel')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <Dropdown
                  options={QUALITY_CHECK_LEVELS.map((level) => ({
                    value: level,
                    label: level,
                  }))}
                  value={newQualityCheck.level || null}
                  data-testid="dc-quality-level"
                  onChange={(level) =>
                    setNewQualityCheck((current) => ({
                      ...current,
                      level,
                      property: level === 'Object' ? '' : current.property,
                    }))
                  }
                  placeholder={t(
                    'dataContract.addDataContract.qualityCheckSelectLevelLabel'
                  )}
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-ink mb-1">
                  {t('dataContract.addDataContract.qualityCheckTypeLabel')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <Dropdown
                  options={QUALITY_CHECK_TYPES.map((type) => ({
                    value: type.value,
                    label: type.label,
                  }))}
                  value={newQualityCheck.type}
                  onChange={(type) =>
                    setNewQualityCheck((current) => ({ ...current, type }))
                  }
                />
              </div>
            </div>
          )}

          {(newQualityCheck.level === 'Property' || !isAdvanced) &&
            newQualityCheck.template !== 'row-count' && (
              <div>
                <label className="block text-[13px] font-medium text-ink mb-1">
                  {t('dataContract.addDataContract.qualityCheckPropertyLabel')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <Dropdown
                  options={propertyOptions}
                  value={newQualityCheck.property || null}
                  data-testid="dc-quality-property"
                  onChange={(property) =>
                    setNewQualityCheck((current) => ({
                      ...current,
                      property,
                    }))
                  }
                  placeholder={t(
                    newQualityCheck.template === 'freshness'
                      ? 'dataContract.addDataContract.qualityTimestampPropertyPlaceholder'
                      : 'dataContract.addDataContract.qualityCheckSelectPropertyLabel'
                  )}
                />
                {newQualityCheck.template === 'freshness' &&
                  propertyOptions.length === 0 && (
                    <p className="text-xs text-amber-700 mt-1.5">
                      {t(
                        'dataContract.addDataContract.qualityTimestampPropertyMissing'
                      )}
                    </p>
                  )}
              </div>
            )}

          {newQualityCheck.template === 'not-null-ratio' && (
            <Input
              type="number"
              min="0"
              max="1"
              step="0.01"
              label={t('dataContract.addDataContract.qualityRatioLabel')}
              required
              value={newQualityCheck.ratioThreshold}
              data-testid="dc-quality-ratio"
              onChange={(event) =>
                setNewQualityCheck((current) => ({
                  ...current,
                  ratioThreshold: event.target.value,
                }))
              }
            />
          )}

          {(newQualityCheck.template === 'range' ||
            newQualityCheck.template === 'row-count') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="number"
                label={t('dataContract.addDataContract.qualityMinimumLabel')}
                required
                value={newQualityCheck.minimum}
                data-testid="dc-quality-minimum"
                onChange={(event) =>
                  setNewQualityCheck((current) => ({
                    ...current,
                    minimum: event.target.value,
                  }))
                }
              />
              <Input
                type="number"
                label={t('dataContract.addDataContract.qualityMaximumLabel')}
                required
                value={newQualityCheck.maximum}
                data-testid="dc-quality-maximum"
                onChange={(event) =>
                  setNewQualityCheck((current) => ({
                    ...current,
                    maximum: event.target.value,
                  }))
                }
              />
            </div>
          )}

          {newQualityCheck.template === 'allowed-values' && (
            <Textarea
              label={t(
                'dataContract.addDataContract.qualityAllowedValuesLabel'
              )}
              hint={t('dataContract.addDataContract.qualityAllowedValuesHint')}
              required
              value={newQualityCheck.allowedValues}
              data-testid="dc-quality-allowed-values"
              onChange={(event) =>
                setNewQualityCheck((current) => ({
                  ...current,
                  allowedValues: event.target.value,
                }))
              }
            />
          )}

          {newQualityCheck.template === 'freshness' && (
            <Input
              type="number"
              min="0.01"
              step="0.01"
              label={t(
                'dataContract.addDataContract.qualityFreshnessHoursLabel'
              )}
              hint={t('dataContract.addDataContract.qualityFreshnessUtcHint')}
              required
              value={newQualityCheck.freshnessHours}
              data-testid="dc-quality-freshness-hours"
              onChange={(event) =>
                setNewQualityCheck((current) => ({
                  ...current,
                  freshnessHours: event.target.value,
                }))
              }
            />
          )}

          {isAdvanced && (
            <>
              <div>
                <label className="block text-[13px] font-medium text-ink mb-1">
                  {t('dataContract.addDataContract.qualityCheckQueryLabel')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <SqlEditor
                  value={newQualityCheck.query}
                  onChange={(query) =>
                    setNewQualityCheck((current) => ({ ...current, query }))
                  }
                  onErrorsChange={setSqlErrors}
                  rules={sqlRules}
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
                  <p className="mt-1 text-xs text-amber-800">
                    {t(
                      'dataContract.addDataContract.columnPlaceholderRequiresProperty'
                    )}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-[13px] font-medium text-ink">
                  {t(
                    'dataContract.addDataContract.qualityCheckConstraintsLabel'
                  )}
                </label>
                <div className="flex flex-wrap gap-2 items-end">
                  <Dropdown
                    options={QUALITY_CHECK_OPERATORS.map((operator) => ({
                      value: operator,
                      label: operator,
                    }))}
                    value={newConstraint.operator || null}
                    onChange={(operator) =>
                      setNewConstraint({
                        ...newConstraint,
                        operator,
                        value: '',
                        valueMin: '',
                        valueMax: '',
                      })
                    }
                    placeholder={t(
                      'dataContract.addDataContract.constraintSelectOperatorLabel'
                    )}
                  />
                  {['mustBeBetween', 'mustNotBeBetween'].includes(
                    newConstraint.operator
                  ) ? (
                    <>
                      <Input
                        type="text"
                        className="w-28"
                        value={newConstraint.valueMin}
                        onChange={(event) =>
                          setNewConstraint({
                            ...newConstraint,
                            valueMin: event.target.value,
                          })
                        }
                        placeholder={t(
                          'dataContract.addDataContract.constraintMinValueLabel'
                        )}
                      />
                      <Input
                        type="text"
                        className="w-28"
                        value={newConstraint.valueMax}
                        onChange={(event) =>
                          setNewConstraint({
                            ...newConstraint,
                            valueMax: event.target.value,
                          })
                        }
                        placeholder={t(
                          'dataContract.addDataContract.constraintMaxValueLabel'
                        )}
                      />
                    </>
                  ) : (
                    <Input
                      type="text"
                      className="w-40"
                      value={newConstraint.value}
                      onChange={(event) =>
                        setNewConstraint({
                          ...newConstraint,
                          value: event.target.value,
                        })
                      }
                      placeholder={t(
                        'dataContract.addDataContract.constraintValueLabel'
                      )}
                    />
                  )}
                  <Button
                    variant="primary"
                    onClick={handleAddConstraint}
                    disabled={!isConstraintValid()}
                  >
                    {t('dataContract.addDataContract.addConstraintButton')}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {newQualityCheck.constraints.length > 0 ? (
                    newQualityCheck.constraints.map((constraint, index) => (
                      <ConstraintPill
                        key={`${constraint.operator}-${index}`}
                        text={`${constraint.operator}: ${JSON.stringify(constraint.value)}`}
                        onRemove={() =>
                          setNewQualityCheck((current) => ({
                            ...current,
                            constraints: current.constraints.filter(
                              (_, itemIndex) => itemIndex !== index
                            ),
                          }))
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
            </>
          )}

          {generatedPreview && (
            <div
              className="rounded-lg border border-gray-200 bg-gray-50 p-3"
              data-testid="dc-quality-sql-preview"
            >
              <p className="text-xs font-semibold text-muted uppercase tracking-wide mb-1.5">
                {t('dataContract.addDataContract.qualityGeneratedSqlLabel')}
              </p>
              <code className="block text-xs text-ink whitespace-pre-wrap">
                {generatedPreview.query}
              </code>
            </div>
          )}

          {formError && (
            <p className="text-xs text-red-600" role="alert">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button variant="neutral" onClick={resetEditor}>
              {t('buttons.cancel')}
            </Button>
            <Button
              variant="primary"
              data-testid="dc-quality-save"
              onClick={saveQualityCheck}
              disabled={!canSubmit}
            >
              {editingTarget
                ? t('buttons.saveChanges')
                : t('dataContract.addDataContract.addQualityCheckButton')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
