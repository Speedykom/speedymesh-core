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

const INPUT_CLS =
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white';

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

  const isPropertyValid = (): boolean =>
    isValidObjectOrPropertyName(newProperty.name, t).isValid &&
    newProperty.logicalType !== '';

  const cancel = () => {
    setIsAddingProperty(false);
    setEditingProperty(null);
    setNewProperty({ name: '', logicalType: '', constraints: [] });
  };

  return (
    <motion.div
      className="mt-4 border border-[#EBE6E8] rounded-[8px] bg-white p-5 space-y-5"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.15 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold text-[#0B0B0B] flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-[#56A09A]" />
          {editingProperty !== null
            ? t('dataContract.addDataContract.sections.editProperty')
            : t('dataContract.addDataContract.sections.addNewProperty')}
        </p>
        <button
          onClick={cancel}
          className="p-1 rounded hover:bg-gray-100 text-[#717171] transition-colors"
          data-testid="dc-prop-close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Property Name */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
          {t('dataContract.addDataContract.labels.propertyName')}
        </label>
        <input
          type="text"
          value={newProperty.name}
          onChange={(e) =>
            setNewProperty({ ...newProperty, name: e.target.value })
          }
          placeholder={
            t('dataContract.addDataContract.placeholders.propertyName') || ''
          }
          className={`${INPUT_CLS} ${
            newProperty.name &&
            !isValidObjectOrPropertyName(newProperty.name, t).isValid
              ? 'border-red-400'
              : ''
          }`}
          data-testid="dc-prop-name"
        />
        {newProperty.name &&
          !isValidObjectOrPropertyName(newProperty.name, t).isValid && (
            <p className="mt-1 text-[12px] text-red-500">
              {isValidObjectOrPropertyName(newProperty.name, t).errorMessage}
            </p>
          )}
      </div>

      {/* Logical Type */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-2">
          {t('dataContract.addDataContract.labels.logicalType')}
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {LOGICAL_TYPES.map((type) => {
            const TypeIcon = type.icon;
            const isSelected = newProperty.logicalType === type.value;
            return (
              <button
                key={type.value}
                type="button"
                onClick={() =>
                  setNewProperty({ ...newProperty, logicalType: type.value })
                }
                className={`flex items-center gap-1.5 px-2.5 py-2 rounded-[6px] border text-[12px] font-medium transition-colors ${
                  isSelected
                    ? 'border-[#56A09A] bg-[#56A09A]/8 text-[#56A09A]'
                    : 'border-[#EBE6E8] text-[#717171] hover:border-[#56A09A] hover:text-[#56A09A]'
                }`}
                data-testid={`dc-prop-type-${type.value}`}
              >
                <div
                  className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 ${type.color}`}
                >
                  <TypeIcon className="w-2.5 h-2.5 text-white" />
                </div>
                {t(`dataContract.addDataContract.logicalTypes.${type.value}`)}
                {isSelected && (
                  <Check className="w-3 h-3 ml-auto flex-shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Constraints */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-2">
          {t('dataContract.addDataContract.labels.constraints')}
        </label>
        <div className="flex flex-wrap gap-2">
          {AVAILABLE_CONSTRAINTS.map((constraint) => {
            const ConstraintIcon = constraint.icon;
            const isSelected = newProperty.constraints?.includes(
              constraint.value
            );
            return (
              <button
                key={constraint.value}
                type="button"
                onClick={() => toggleConstraint(constraint.value)}
                className={`flex items-center gap-1.5 px-3 h-[32px] rounded-[6px] border text-[12px] font-medium transition-colors ${
                  isSelected
                    ? 'border-[#56A09A] bg-[#56A09A]/8 text-[#56A09A]'
                    : 'border-[#EBE6E8] text-[#717171] hover:border-[#56A09A] hover:text-[#56A09A]'
                }`}
                data-testid={`dc-prop-constraint-${constraint.value}`}
              >
                <div
                  className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 ${constraint.color}`}
                >
                  <ConstraintIcon className="w-2.5 h-2.5 text-white" />
                </div>
                {t(
                  `dataContract.addDataContract.constraints.${constraint.value.toLowerCase().replace(/\s+/g, '')}`
                )}
                {isSelected && <Check className="w-3 h-3" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <button
          onClick={handleAddProperty}
          disabled={!isPropertyValid()}
          className="flex items-center justify-center gap-1.5 h-[34px] px-4 bg-[#56A09A] hover:bg-[#4a908a] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
          data-testid="dc-prop-save"
        >
          <Save className="w-3.5 h-3.5" />
          {editingProperty !== null
            ? t('dataContract.addDataContract.buttons.update')
            : t('dataContract.addDataContract.buttons.add')}
        </button>
        <button
          onClick={cancel}
          className="flex items-center justify-center gap-1.5 h-[34px] px-4 border border-[#EBE6E8] hover:bg-gray-50 text-[#717171] rounded-[6px] text-[13px] font-medium transition-colors"
          data-testid="dc-prop-cancel"
        >
          {t('dataContract.addDataContract.buttons.cancel')}
        </button>
      </div>
    </motion.div>
  );
};
