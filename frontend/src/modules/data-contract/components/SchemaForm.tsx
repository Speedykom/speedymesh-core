import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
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
import { ImportSchemaFromFile } from './ImportSchemaFromFile';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';
import Button from '@/common/components/ui/Button';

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
}) => {
  const { t } = useTranslation();
  const [isImporting, setIsImporting] = useState(false);
  const importPanelRef = useRef<HTMLDivElement>(null);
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
        <div className="flex items-center justify-between mb-3">
          <p className="text-[13px] font-medium text-ink">
            {t('dataContract.addDataContract.sections.properties')}
          </p>
          <div className="flex items-center gap-2">
            {handleImportSchema && (
              <Button
                variant={isImporting ? 'primary' : 'neutral'}
                size="sm"
                icon={Upload}
                aria-pressed={isImporting}
                onClick={() => {
                  setIsImporting(!isImporting);
                  if (!isImporting) setIsAddingProperty(false);
                }}
                data-testid="dc-import-schema"
              >
                {t('dataContract.addDataContract.buttons.importFromFile')}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={Plus}
              onClick={() => {
                setIsAddingProperty(true);
                setIsImporting(false);
              }}
              data-testid="dc-add-property"
            >
              {t('dataContract.addDataContract.buttons.addProperty')}
            </Button>
          </div>
        </div>

        {/* Properties table */}
        {schema.properties.length > 0 ? (
          <div
            className="border border-hairline rounded-[8px] overflow-hidden"
            data-testid="dc-props-list"
          >
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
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
              <tbody className="divide-y divide-hairline">
                {schema.properties.map((property, index) => {
                  const typeInfo = LOGICAL_TYPES.find(
                    (lt) => lt.value === property.logicalType
                  );

                  return (
                    <tr
                      key={`${property.name}-${index}`}
                      className="hover:bg-gray-50 transition-colors"
                    >
                      <td className="px-4 py-3 text-[13px] font-medium text-ink">
                        {property.name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-white text-xs font-medium ${typeInfo?.color || 'bg-gray-400'}`}
                        >
                          {property.logicalType.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {property.constraints?.map((constraint, idx) => {
                            const constraintInfo = AVAILABLE_CONSTRAINTS.find(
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
                    </tr>
                  );
                })}
              </tbody>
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
            <div ref={importPanelRef}>
              <ImportSchemaFromFile
                key="import"
                existingProperties={schema.properties}
                onApply={(payload) => {
                  setIsImporting(false);
                  handleImportSchema(payload);
                }}
                onCancel={() => setIsImporting(false)}
              />
            </div>
          )}
          {isAddingProperty && (
            <PropertyForm
              newProperty={newProperty}
              setNewProperty={setNewProperty}
              handleAddProperty={handleAddProperty}
              setIsAddingProperty={setIsAddingProperty}
              setEditingProperty={setEditingProperty}
              editingProperty={editingProperty}
              existingProperties={schema.properties}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
