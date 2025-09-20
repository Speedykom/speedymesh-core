import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Database,
  Columns,
  TableIcon,
  Hash,
  Shield,
  Edit3,
  Trash2,
  Plus,
} from 'lucide-react';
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

  // property editing state/handlers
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
    <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
      {/* Object Name + Physical Type */}
      <motion.div
        className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1 }}
      >
        <div className="xl:col-span-2 bg-gradient-to-br from-white to-blue-50 border border-blue-200 rounded-xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Database className="w-4 h-4 text-blue-600" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.sections.objectName')}
            </h3>
          </div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.dataObjectName')}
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
            className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
              schema.name &&
              !isValidObjectOrPropertyName(schema.name, t).isValid
                ? 'border-red-500'
                : 'border-gray-300'
            }`}
            data-testid="dc-object-name"
          />
          {schema.name &&
            !isValidObjectOrPropertyName(schema.name, t).isValid && (
              <p className="mt-1 text-sm text-red-600">
                {isValidObjectOrPropertyName(schema.name, t).errorMessage}
              </p>
            )}
        </div>

        <div className="bg-gradient-to-br from-white to-purple-50 border border-purple-200 rounded-xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-purple-100 rounded-lg">
              <Columns className="w-4 h-4 text-purple-600" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.sections.physicalType')}
            </h3>
          </div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.physicalType')}
          </label>
          <div className="space-y-2">
            {DATA_OBJECT_TYPES.map((type) => {
              const TypeIcon = type.icon;
              return (
                <motion.button
                  key={type.value}
                  disabled={type.disabled}
                  onClick={() =>
                    onSchemaChange({ ...schema, physicalType: type.value })
                  }
                  className={`flex items-center gap-3 w-full p-2 sm:p-3 rounded-lg border-2 transition-all ${
                    type.disabled
                      ? 'cursor-not-allowed opacity-50 bg-gray-100 border-gray-100 text-gray-400'
                      : schema.physicalType === type.value
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                  }`}
                  whileHover={!type.disabled ? { scale: 1.02 } : {}}
                  whileTap={!type.disabled ? { scale: 0.98 } : {}}
                  data-testid={`dc-physical-${type.value}`}
                >
                  <TypeIcon className="w-4 h-4" />
                  <span className="font-medium">{type.label}</span>
                </motion.button>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* Properties List + Add/Edit Property */}
      <motion.div
        className="bg-gradient-to-br from-white to-gray-50 border border-gray-200 rounded-xl p-4 sm:p-5 shadow-sm"
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-gray-100 rounded-lg">
              <TableIcon className="w-4 h-4 text-gray-600" />
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-gray-900">
              {t('dataContract.addDataContract.sections.properties')}
            </h3>
          </div>

          <motion.button
            onClick={() => setIsAddingProperty(true)}
            className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors w-full sm:w-auto justify-center"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            data-testid="dc-add-property"
          >
            <Plus className="w-4 h-4" />
            {t('dataContract.addDataContract.buttons.addProperty')}
          </motion.button>
        </div>

        {/* Desktop Table */}
        <AnimatePresence>
          {schema.properties.length > 0 && (
            <motion.div
              className="mb-4"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              data-testid="dc-props-list"
            >
              <div className="bg-gradient-to-r from-primary/5 to-primary/10 rounded-lg p-3 sm:p-4">
                <div className="hidden lg:block">
                  <div className="grid grid-cols-12 gap-4 font-medium text-sm text-gray-700 mb-3 px-2">
                    <div className="col-span-4 flex items-center gap-2">
                      <Hash className="w-4 h-4 text-primary" />
                      {t('dataContract.addDataContract.labels.propertyName')}
                    </div>
                    <div className="col-span-3 flex items-center gap-2">
                      <Database className="w-4 h-4 text-primary" />
                      {t('dataContract.addDataContract.labels.type')}
                    </div>
                    <div className="col-span-4 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-primary" />
                      {t('dataContract.addDataContract.labels.constraints')}
                    </div>
                    <div className="col-span-1 text-center">
                      {t('dataContract.addDataContract.labels.actions')}
                    </div>
                  </div>

                  {schema.properties.map((property, index) => {
                    const typeInfo = LOGICAL_TYPES.find(
                      (t) => t.value === property.logicalType
                    );
                    const TypeIcon = typeInfo?.icon || Hash;

                    return (
                      <motion.div
                        key={`${property.name}-${index}`}
                        className="grid grid-cols-12 gap-4 items-center py-3 px-2 bg-white rounded-lg mb-2 shadow-sm border border-primary/10"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.05 }}
                        whileHover={{ scale: 1.01 }}
                      >
                        <div className="col-span-4 font-semibold text-gray-900 flex items-center gap-2">
                          <Hash className="w-4 h-4 text-gray-400" />
                          {property.name}
                        </div>
                        <div className="col-span-3">
                          <div
                            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-white text-sm font-medium ${typeInfo?.color || 'bg-gray-500'}`}
                          >
                            <TypeIcon className="w-3 h-3" />
                            {property.logicalType.toUpperCase()}
                          </div>
                        </div>
                        <div className="col-span-4">
                          <div className="flex flex-wrap gap-1">
                            {property.constraints?.map((constraint, idx) => {
                              const constraintInfo = AVAILABLE_CONSTRAINTS.find(
                                (c) => c.value === constraint
                              );
                              const ConstraintIcon =
                                constraintInfo?.icon || Shield;

                              return (
                                <div
                                  key={`${constraint}-${idx}`}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-white text-xs font-medium ${constraintInfo?.color || 'bg-gray-500'}`}
                                >
                                  <ConstraintIcon className="w-3 h-3" />
                                  {constraint}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        <div className="col-span-1 flex justify-center gap-1">
                          <motion.button
                            onClick={() => startEditProperty(index)}
                            className="p-1 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            data-testid={`dc-prop-edit-${index}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </motion.button>
                          <motion.button
                            onClick={() => removeProperty(index)}
                            className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            data-testid={`dc-prop-del-${index}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </motion.button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Mobile List */}
                <div className="lg:hidden space-y-3">
                  {schema.properties.map((property, index) => {
                    const typeInfo = LOGICAL_TYPES.find(
                      (t) => t.value === property.logicalType
                    );
                    const TypeIcon = typeInfo?.icon || Hash;

                    return (
                      <motion.div
                        key={`${property.name}-m-${index}`}
                        className="bg-white rounded-lg p-4 shadow-sm border border-primary/10"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.05 }}
                      >
                        <div className="flex items-center justify-between mb-3">
                          <div className="font-semibold text-gray-900 flex items-center gap-2">
                            <Hash className="w-4 h-4 text-gray-400" />
                            {property.name}
                          </div>
                          <div className="flex gap-1">
                            <motion.button
                              onClick={() => startEditProperty(index)}
                              className="p-2 text-blue-500 hover:text-blue-700 hover:bg-blue-50 rounded"
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              data-testid={`dc-prop-edit-${index}`}
                            >
                              <Edit3 className="w-4 h-4" />
                            </motion.button>
                            <motion.button
                              onClick={() => removeProperty(index)}
                              className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                              whileHover={{ scale: 1.1 }}
                              whileTap={{ scale: 0.9 }}
                              data-testid={`dc-prop-del-${index}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </motion.button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div
                            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-white text-sm font-medium ${typeInfo?.color || 'bg-gray-500'}`}
                          >
                            <TypeIcon className="w-3 h-3" />
                            {property.logicalType.toUpperCase()}
                          </div>
                          {Array.isArray(property.constraints) &&
                            property.constraints?.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {property.constraints?.map(
                                  (constraint, idx) => {
                                    const constraintInfo =
                                      AVAILABLE_CONSTRAINTS.find(
                                        (c) => c.value === constraint
                                      );
                                    const ConstraintIcon =
                                      constraintInfo?.icon || Shield;

                                    return (
                                      <div
                                        key={`${constraint}-m-${idx}`}
                                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-white text-xs font-medium ${constraintInfo?.color || 'bg-gray-500'}`}
                                      >
                                        <ConstraintIcon className="w-3 h-3" />
                                        {constraint}
                                      </div>
                                    );
                                  }
                                )}
                              </div>
                            )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Add/Edit property sheet */}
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
      </motion.div>
    </div>
  );
};
