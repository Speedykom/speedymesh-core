import React from 'react';
import { AnimatePresence } from 'framer-motion';
import { X, Plus, Edit3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isValidObjectOrPropertyName } from '@/common/utils/formValidators';
import {
  DATA_OBJECT_TYPES,
  LOGICAL_TYPES,
  AVAILABLE_CONSTRAINTS,
} from '../utils/constants';
import type { Property } from '../interface';
import { PropertyForm } from './PropertyForm';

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
}) => {
  const { t } = useTranslation();

  const startEditProperty = (index: number) => {
    const p = schema.properties[index];
    setNewProperty({ ...p, constraints: p.constraints || [] });
    setEditingProperty(index);
    setIsAddingProperty(true);
  };

  return (
    <div className="space-y-6">
      {/* Object Name + Physical Type row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Object Name */}
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('dataContract.addDataContract.labels.dataObjectName')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={schema.name}
            onChange={(e) =>
              onSchemaChange({ ...schema, name: e.target.value })
            }
            placeholder={
              t('dataContract.addDataContract.placeholders.objectName') || ''
            }
            className={`w-full h-[38px] px-3 border rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white ${
              schema.name &&
              !isValidObjectOrPropertyName(schema.name, t).isValid
                ? 'border-red-400'
                : 'border-[#EBE6E8]'
            }`}
            data-testid="dc-object-name"
          />
          {schema.name &&
            !isValidObjectOrPropertyName(schema.name, t).isValid && (
              <p className="mt-1 text-[12px] text-red-500">
                {isValidObjectOrPropertyName(schema.name, t).errorMessage}
              </p>
            )}
        </div>

        {/* Physical Type */}
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t('dataContract.addDataContract.labels.physicalType')}{' '}
            <span className="text-red-500">*</span>
          </label>
          <select
            value={schema.physicalType}
            onChange={(e) =>
              onSchemaChange({ ...schema, physicalType: e.target.value })
            }
            className="w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
            data-testid="dc-physical-type-select"
          >
            <option value="">
              {t(
                'dataContract.addDataContract.placeholders.selectPhysicalType'
              ) || 'Select type...'}
            </option>
            {DATA_OBJECT_TYPES.map((type) => (
              <option
                key={type.value}
                value={type.value}
                disabled={type.disabled}
              >
                {type.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Properties section */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <p className="text-[13px] font-medium text-[#0B0B0B]">
            {t('dataContract.addDataContract.sections.properties')}
          </p>
          <button
            onClick={() => setIsAddingProperty(true)}
            className="flex items-center gap-1.5 h-[30px] px-3 border border-[#56A09A] text-[#56A09A] hover:bg-[#56A09A] hover:text-white rounded-[6px] text-[13px] font-medium transition-colors"
            data-testid="dc-add-property"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('dataContract.addDataContract.buttons.addProperty')}
          </button>
        </div>

        {/* Properties table */}
        {schema.properties.length > 0 ? (
          <div
            className="border border-[#EBE6E8] rounded-[8px] overflow-hidden"
            data-testid="dc-props-list"
          >
            <table className="w-full text-sm">
              <thead className="bg-[#f9fafb]">
                <tr>
                  <th className="text-left px-4 py-3 text-[12px] font-medium text-[#717171]">
                    {t('dataContract.addDataContract.labels.propertyName')}
                  </th>
                  <th className="text-left px-4 py-3 text-[12px] font-medium text-[#717171]">
                    {t('dataContract.addDataContract.labels.type')}
                  </th>
                  <th className="text-left px-4 py-3 text-[12px] font-medium text-[#717171]">
                    {t('dataContract.addDataContract.labels.constraints')}
                  </th>
                  <th className="px-4 py-3 text-[12px] font-medium text-[#717171] text-center w-20">
                    {t('dataContract.addDataContract.labels.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6E8]">
                {schema.properties.map((property, index) => {
                  const typeInfo = LOGICAL_TYPES.find(
                    (lt) => lt.value === property.logicalType
                  );

                  return (
                    <tr
                      key={`${property.name}-${index}`}
                      className="hover:bg-[#f9fafb] transition-colors"
                    >
                      <td className="px-4 py-3 text-[13px] font-medium text-[#0B0B0B]">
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
                          <button
                            onClick={() => startEditProperty(index)}
                            className="p-1 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded transition-colors"
                            data-testid={`dc-prop-edit-${index}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => removeProperty(index)}
                            className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                            data-testid={`dc-prop-del-${index}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="border border-dashed border-[#EBE6E8] rounded-[8px] p-6 text-center text-[13px] text-[#717171]">
            {t('dataContract.addDataContract.noProperties')}
          </div>
        )}

        {/* Add/Edit property form */}
        <AnimatePresence>
          {isAddingProperty && (
            <PropertyForm
              newProperty={newProperty}
              setNewProperty={setNewProperty}
              handleAddProperty={handleAddProperty}
              setIsAddingProperty={setIsAddingProperty}
              setEditingProperty={setEditingProperty}
              editingProperty={editingProperty}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
