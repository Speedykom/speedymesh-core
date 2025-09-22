import { motion } from 'framer-motion';
import { Plus, X, Save, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isValidObjectOrPropertyName } from '@/common/utils/formValidators';
import { LOGICAL_TYPES, AVAILABLE_CONSTRAINTS } from '../utils/constants';
import type { Property } from '../interface';

interface PropertyFormProps {
  newProperty: Property;
  setNewProperty: (property: Property) => void;
  handleAddProperty: () => void;
  setIsAddingProperty: (value: boolean) => void;
  setEditingProperty: (index: number | null) => void;
  editingProperty: number | null;
}

export const PropertyForm = ({
  newProperty,
  setNewProperty,
  handleAddProperty,
  setIsAddingProperty,
  setEditingProperty,
  editingProperty,
}: PropertyFormProps) => {
  const { t } = useTranslation();

  const toggleConstraint = (constraint: string) => {
    setNewProperty({
      ...newProperty,
      constraints: newProperty.constraints?.includes(constraint)
        ? newProperty.constraints.filter((c) => c !== constraint)
        : [...(newProperty.constraints ?? []), constraint],
    });
  };

  const isPropertyValid = (): boolean => {
    return (
      isValidObjectOrPropertyName(newProperty.name, t).isValid &&
      newProperty.logicalType !== ''
    );
  };

  return (
    <motion.div
      className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-lg p-4 sm:p-5 border-2 border-dashed border-primary/30"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
    >
      <div className="flex items-center justify-between mb-4">
        <h4 className="font-semibold text-gray-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-primary" />
          {editingProperty !== null
            ? t('dataContract.addDataContract.sections.editProperty')
            : t('dataContract.addDataContract.sections.addNewProperty')}
        </h4>
        <button
          onClick={() => {
            setIsAddingProperty(false);
            setEditingProperty(null);
            setNewProperty({ name: '', logicalType: '', constraints: [] });
          }}
          className="p-1 hover:bg-gray-200 rounded"
          data-testid="dc-prop-close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.propertyName')}
          </label>
          <input
            type="text"
            value={newProperty.name}
            onChange={(e) =>
              setNewProperty({ ...newProperty, name: e.target.value })
            }
            placeholder={t(
              'dataContract.addDataContract.placeholders.propertyName'
            )}
            className={`w-full px-4 py-3 border rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all ${
              newProperty.name &&
              !isValidObjectOrPropertyName(newProperty.name, t).isValid
                ? 'border-red-500'
                : 'border-gray-300'
            }`}
            data-testid="dc-prop-name"
          />
          {newProperty.name &&
            !isValidObjectOrPropertyName(newProperty.name, t).isValid && (
              <p className="mt-1 text-sm text-red-600">
                {isValidObjectOrPropertyName(newProperty.name, t).errorMessage}
              </p>
            )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.logicalType')}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3">
            {LOGICAL_TYPES.map((type) => {
              const TypeIcon = type.icon;
              return (
                <motion.button
                  key={type.value}
                  onClick={() =>
                    setNewProperty({ ...newProperty, logicalType: type.value })
                  }
                  className={`flex flex-col sm:flex-row items-center gap-2 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                    newProperty.logicalType === type.value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-gray-200 hover:border-gray-300 bg-white'
                  }`}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  data-testid={`dc-prop-type-${type.value}`}
                >
                  <div className={`p-1 rounded ${type.color} text-white`}>
                    <TypeIcon className="w-3 h-3" />
                  </div>
                  <span className="text-xs sm:text-sm font-medium text-center">
                    {t(
                      `dataContract.addDataContract.logicalTypes.${type.value}`
                    )}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            {t('dataContract.addDataContract.labels.constraints')}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
            {AVAILABLE_CONSTRAINTS.map((constraint) => {
              const ConstraintIcon = constraint.icon;
              const isSelected = newProperty.constraints?.includes(
                constraint.value
              );

              return (
                <motion.button
                  key={constraint.value}
                  onClick={() => toggleConstraint(constraint.value)}
                  className={`flex items-center gap-2 sm:gap-3 p-2 sm:p-3 rounded-lg border-2 transition-all ${
                    isSelected
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-gray-200 hover:border-gray-300 bg-white'
                  }`}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  data-testid={`dc-prop-constraint-${constraint.value}`}
                >
                  <div className={`p-1 rounded ${constraint.color} text-white`}>
                    <ConstraintIcon className="w-3 h-3" />
                  </div>
                  <span className="text-sm font-medium">
                    {t(
                      `dataContract.addDataContract.constraints.${constraint.value.toLowerCase().replace(/\s+/g, '')}`
                    )}
                  </span>
                  {isSelected && (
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

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <motion.button
            onClick={handleAddProperty}
            disabled={!isPropertyValid()}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            data-testid="dc-prop-save"
          >
            <Save className="w-4 h-4" />
            {editingProperty !== null
              ? t('dataContract.addDataContract.buttons.update')
              : t('dataContract.addDataContract.buttons.add')}
          </motion.button>

          <button
            onClick={() => {
              setIsAddingProperty(false);
              setEditingProperty(null);
              setNewProperty({ name: '', logicalType: '', constraints: [] });
            }}
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors"
            data-testid="dc-prop-cancel"
          >
            {t('dataContract.addDataContract.buttons.cancel')}
          </button>
        </div>
      </div>
    </motion.div>
  );
};
