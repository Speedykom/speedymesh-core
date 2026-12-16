import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, Reorder } from 'framer-motion';
import { X, Plus, Edit3, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isValidObjectOrPropertyName } from '@/common/utils/formValidators';
import {
  DATA_OBJECT_TYPES,
  LOGICAL_TYPES,
  AVAILABLE_CONSTRAINTS,
} from '../utils/constants';
import type { Property, ImportApplyPayload } from '../interface';
import { PropertyForm } from './PropertyForm';
import { DraggableRow, DragHandle } from './DraggableRow';
import { moveRow } from '../utils/importReview';
import { ImportSchemaFromFile } from './ImportSchemaFromFile';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

interface SchemaFormProps {
  schema: {
    name: string;
    physicalType: string;
    properties: Property[];
  };
  onSchemaChange: (schema: {
    name: string;
    physicalType: string;
    properties: Property[];
  }) => void;
  isAddingProperty: boolean;
  setIsAddingProperty: (value: boolean) => void;
  newProperty: Property;
  setNewProperty: (property: Property) => void;
  editingProperty: number | null;
  setEditingProperty: (index: number | null) => void;
  handleAddProperty: () => void;
  removeProperty: (index: number) => void;
  /** Wired by both views so the import panel can apply into
   * formData.schema through the same owner-state pattern as handleAddProperty. */
  handleImportSchema?: (payload: ImportApplyPayload) => void;
  /** Puts back what the last import changed. When given, the success message offers Undo. */
  handleUndoImport?: () => void;
  /** Called when the columns change after an import, which ends the Undo. */
  onSchemaEditedAfterImport?: () => void;
  /** When given, the success message after an import offers a way on to the next step. */
  onContinue?: () => void;
}

export const SchemaForm: React.FC<SchemaFormProps> = ({
  schema,
  onSchemaChange,
  isAddingProperty,
  setIsAddingProperty,
  newProperty,
  setNewProperty,
  editingProperty,
  setEditingProperty,
  handleAddProperty,
  removeProperty,
  handleImportSchema,
  handleUndoImport,
  onSchemaEditedAfterImport,
  onContinue,
}) => {
  const { t } = useTranslation();
  const [isImporting, setIsImporting] = useState(false);
  // What the last import did, in plain words, until the person moves on.
  const [importNotice, setImportNotice] = useState<string | null>(null);
  // The columns the last import brought in, tinted for a moment so they are easy to spot.
  const [freshNames, setFreshNames] = useState<string[]>([]);
  // Undo puts back the schema from before the import, so it would take any
  // later change (a new property, an edit, a move, a delete) away too. The
  // next change to the columns therefore ends it, message and snapshot.
  const awaitingImport = useRef(false);
  const importedProperties = useRef<Property[] | null>(null);
  useEffect(() => {
    if (!importNotice) {
      importedProperties.current = null;
      return;
    }
    if (awaitingImport.current) {
      awaitingImport.current = false;
      importedProperties.current = schema.properties;
      return;
    }
    if (
      importedProperties.current &&
      schema.properties !== importedProperties.current
    ) {
      importedProperties.current = null;
      setImportNotice(null);
      setFreshNames([]);
      onSchemaEditedAfterImport?.();
    }
  }, [schema.properties, importNotice, onSchemaEditedAfterImport]);
  const importPanelRef = useRef<HTMLDivElement>(null);
  const propertyFormRef = useRef<HTMLTableSectionElement>(null);
  const nameValidation = isValidObjectOrPropertyName(schema.name, t);

  // When the import panel opens under a long property list, scroll it into
  // view so it doesn't look like nothing happened.
  useEffect(() => {
    if (isImporting)
      importPanelRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
  }, [isImporting]);

  // Show the new columns: scroll to the first one and tint them for a few seconds.
  useEffect(() => {
    if (freshNames.length === 0) return;
    document
      .querySelector('[data-fresh="true"]')
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const timer = setTimeout(() => setFreshNames([]), 4000);
    return () => clearTimeout(timer);
  }, [freshNames]);

  // Same for the property form, whether it is a new property or an edit.
  useEffect(() => {
    if (isAddingProperty)
      propertyFormRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
  }, [isAddingProperty]);

  const startEditProperty = (index: number) => {
    const p = schema.properties[index];
    setNewProperty({ ...p, constraints: p.constraints || [] });
    setEditingProperty(index);
    setIsAddingProperty(true);
    setIsImporting(false);
  };

  return (
    <div className="space-y-6">
      {/* Object Name + Physical Type row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Object Name */}
        <Input
          type="text"
          label={t('dataContract.addDataContract.labels.dataObjectName')}
          required
          value={schema.name}
          onChange={(e) => onSchemaChange({ ...schema, name: e.target.value })}
          placeholder={
            t('dataContract.addDataContract.placeholders.objectName') || ''
          }
          error={
            schema.name && !nameValidation.isValid
              ? nameValidation.errorMessage
              : undefined
          }
          data-testid="dc-object-name"
        />

        {/* Physical Type */}
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1.5">
            {t('dataContract.addDataContract.labels.physicalType')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <Dropdown
            portal
            options={DATA_OBJECT_TYPES.map((type) => ({
              value: type.value,
              label: type.label,
              disabled: type.disabled,
            }))}
            value={schema.physicalType || null}
            onChange={(value) =>
              onSchemaChange({ ...schema, physicalType: value })
            }
            placeholder={
              t(
                'dataContract.addDataContract.placeholders.selectPhysicalType'
              ) || 'Select type...'
            }
            data-testid="dc-physical-type-select"
          />
        </div>
      </div>

      {/* Properties section */}
      <div>
        <p className="text-[13px] font-medium text-ink mb-2">
          {t('dataContract.addDataContract.sections.properties')}
        </p>
        {/* Two ways to add columns, as choice cards (same pattern as the
            lightweight product's "create new" / "use existing" choice). */}
        <div
          className={`grid gap-3 mb-3 ${
            handleImportSchema ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {[
            {
              id: 'add' as const,
              Icon: Plus,
              label: t('dataContract.addDataContract.choices.addManually'),
              sub: t('dataContract.addDataContract.choices.addManuallySub'),
              active: isAddingProperty,
              testId: 'dc-add-property',
              onClick: () => {
                setIsAddingProperty(true);
                setIsImporting(false);
              },
            },
            ...(handleImportSchema
              ? [
                  {
                    id: 'import' as const,
                    Icon: Upload,
                    label: t('dataContract.addDataContract.choices.importFile'),
                    sub: t(
                      'dataContract.addDataContract.choices.importFileSub'
                    ),
                    active: isImporting,
                    testId: 'dc-import-schema',
                    onClick: () => {
                      setIsImporting(!isImporting);
                      setImportNotice(null);
                      if (!isImporting) setIsAddingProperty(false);
                    },
                  },
                ]
              : []),
          ].map(({ id, Icon, label, sub, active, testId, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              aria-pressed={active}
              data-testid={testId}
              className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                active
                  ? 'border-primary bg-primary/5'
                  : 'border-hairline bg-white hover:border-primary/40 hover:bg-neutral-50'
              }`}
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'bg-gray-100 text-muted'
                }`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p
                  className={`text-[13px] font-semibold leading-5 ${
                    active ? 'text-primary' : 'text-ink'
                  }`}
                >
                  {label}
                </p>
                <p className="text-[11px] text-muted leading-4 mt-0.5">{sub}</p>
              </div>
            </button>
          ))}
        </div>

        {importNotice && (
          <InlineAlert
            variant="success"
            message={
              <span className="flex flex-wrap items-center gap-3">
                <span>{importNotice}</span>
                {onContinue && (
                  <button
                    type="button"
                    onClick={() => {
                      setImportNotice(null);
                      onContinue();
                    }}
                    className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                    data-testid="dc-import-continue"
                  >
                    {t('dataContract.addDataContract.import.continueToSample')}
                  </button>
                )}
                {handleUndoImport && (
                  <button
                    type="button"
                    onClick={() => {
                      handleUndoImport();
                      setImportNotice(null);
                      setFreshNames([]);
                    }}
                    className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                    data-testid="dc-import-undo"
                  >
                    {t('dataContract.addDataContract.import.undo')}
                  </button>
                )}
              </span>
            }
            onDismiss={() => setImportNotice(null)}
            data-testid="dc-import-notice"
          />
        )}

        {/* Properties table */}
        {schema.properties.length > 0 || isAddingProperty ? (
          <div
            className="border border-hairline rounded-[8px] overflow-hidden"
            data-testid="dc-props-list"
          >
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="w-8 px-1 py-3">
                    <span className="sr-only">
                      {t('dataContract.addDataContract.import.order')}
                    </span>
                  </th>
                  <th className="text-left px-4 py-3 text-[12px] font-medium text-muted">
                    {t('dataContract.addDataContract.labels.propertyName')}
                  </th>
                  <th className="text-left px-4 py-3 text-[12px] font-medium text-muted">
                    {t('dataContract.addDataContract.labels.type')}
                  </th>
                  <th className="text-left px-4 py-3 text-[12px] font-medium text-muted">
                    {t('dataContract.addDataContract.labels.constraints')}
                  </th>
                  <th className="px-4 py-3 text-[12px] font-medium text-muted text-center w-20">
                    {t('dataContract.addDataContract.labels.actions')}
                  </th>
                </tr>
              </thead>
              <Reorder.Group
                as="tbody"
                axis="y"
                values={schema.properties}
                onReorder={(properties) =>
                  onSchemaChange({ ...schema, properties })
                }
                className="divide-y divide-hairline"
              >
                {schema.properties.map((property, index) => {
                  return (
                    <DraggableRow
                      key={property.name}
                      value={property}
                      className={`transition-colors duration-700 ${
                        freshNames.includes(property.name)
                          ? 'bg-primary/10'
                          : 'hover:bg-gray-50'
                      }`}
                      testId={`dc-prop-row-${index}`}
                      fresh={freshNames.includes(property.name)}
                    >
                      {(controls) => (
                        <>
                          <td className="w-8 px-1 py-3">
                            <DragHandle
                              controls={controls}
                              enabled
                              label={t(
                                'dataContract.addDataContract.import.dragHandle'
                              )}
                              onMove={(delta) =>
                                onSchemaChange({
                                  ...schema,
                                  properties: moveRow(
                                    schema.properties,
                                    index,
                                    delta
                                  ),
                                })
                              }
                              testId={`dc-prop-handle-${index}`}
                            />
                          </td>
                          <td className="px-4 py-3 text-[13px] font-medium text-ink">
                            {property.name}
                          </td>
                          <td className="px-4 py-3 w-[170px]">
                            <Dropdown
                              portal
                              size="sm"
                              value={property.logicalType || null}
                              onChange={(value) =>
                                onSchemaChange({
                                  ...schema,
                                  properties: schema.properties.map((p, i) =>
                                    i === index
                                      ? { ...p, logicalType: value }
                                      : p
                                  ),
                                })
                              }
                              options={LOGICAL_TYPES.map((lt) => ({
                                value: lt.value,
                                label: lt.label,
                              }))}
                              ariaLabel={t(
                                'dataContract.addDataContract.labels.type'
                              )}
                              className="w-full"
                              data-testid={`dc-prop-type-${index}`}
                            />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              {property.constraints?.map((constraint, idx) => {
                                const constraintInfo =
                                  AVAILABLE_CONSTRAINTS.find(
                                    (c) => c.value === constraint
                                  );
                                return (
                                  <span
                                    key={`${constraint}-${idx}`}
                                    className={`inline-block px-2 py-0.5 rounded-full text-white text-xs font-medium ${constraintInfo?.color || 'bg-gray-400'}`}
                                  >
                                    {constraint}
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={Edit3}
                                aria-label={t('buttons.edit')}
                                onClick={() => startEditProperty(index)}
                                data-testid={`dc-prop-edit-${index}`}
                              />
                              <Button
                                variant="ghost-danger"
                                size="sm"
                                icon={X}
                                aria-label={t('buttons.delete')}
                                onClick={() => removeProperty(index)}
                                data-testid={`dc-prop-del-${index}`}
                              />
                            </div>
                          </td>
                        </>
                      )}
                    </DraggableRow>
                  );
                })}
              </Reorder.Group>
              {isAddingProperty && (
                <tbody
                  ref={propertyFormRef}
                  className="border-t border-hairline"
                >
                  <AnimatePresence>
                    <PropertyForm
                      newProperty={newProperty}
                      setNewProperty={setNewProperty}
                      handleAddProperty={handleAddProperty}
                      setIsAddingProperty={setIsAddingProperty}
                      setEditingProperty={setEditingProperty}
                      editingProperty={editingProperty}
                      existingProperties={schema.properties}
                    />
                  </AnimatePresence>
                </tbody>
              )}
            </table>
          </div>
        ) : (
          <div className="border border-dashed border-hairline rounded-[8px] p-6 text-center text-[13px] text-muted">
            {t('dataContract.addDataContract.noProperties')}
          </div>
        )}

        {/* Import panel and property form are independently toggleable:
            navigating between them never loses state. Cancelling the import
            leaves the form as it was. */}
        <AnimatePresence>
          {isImporting && handleImportSchema && (
            <div ref={importPanelRef} data-testid="dc-import-panel">
              <ImportSchemaFromFile
                key="import"
                existingProperties={schema.properties}
                onApply={(payload) => {
                  setIsImporting(false);
                  awaitingImport.current = true;
                  handleImportSchema(payload);
                  setFreshNames(payload.properties.map((p) => p.name));
                  setImportNotice(
                    t(
                      payload.replaceAll
                        ? 'dataContract.addDataContract.import.appliedReplace'
                        : payload.skippedCount
                          ? 'dataContract.addDataContract.import.appliedAddSkipped'
                          : 'dataContract.addDataContract.import.appliedAdd',
                      {
                        count: payload.properties.length,
                        skipped: payload.skippedCount ?? 0,
                      }
                    )
                  );
                }}
                onCancel={() => setIsImporting(false)}
              />
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
