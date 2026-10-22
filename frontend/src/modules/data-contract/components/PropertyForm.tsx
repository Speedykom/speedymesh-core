import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isValidObjectOrPropertyName } from '@/common/utils/formValidators';
import { LOGICAL_TYPES, AVAILABLE_CONSTRAINTS } from '../utils/constants';
import { isDuplicatePropertyName } from '../utils/helpers';
import type { Property } from '../interface';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';

interface PropertyFormProps {
  newProperty: Property;
  setNewProperty: (property: Property) => void;
  handleAddProperty: () => void;
  setIsAddingProperty: (value: boolean) => void;
  setEditingProperty: (index: number | null) => void;
  editingProperty: number | null;
  existingProperties: Property[];
}

export const PropertyForm = ({
  newProperty,
  setNewProperty,
  handleAddProperty,
  setIsAddingProperty,
  setEditingProperty,
  editingProperty,
  existingProperties,
}: PropertyFormProps) => {
  const { t } = useTranslation();
  const formRef = useRef<HTMLTableRowElement>(null);
  // The form stays open after a new property is added, so the next one can
  // follow: the cursor goes back to the name box, and Cancel becomes Done.
  const startCount = useRef(existingProperties.length);
  const addedSome =
    editingProperty === null && existingProperties.length > startCount.current;

  useEffect(() => {
    if (!addedSome) return;
    formRef.current
      ?.querySelector<HTMLInputElement>('[data-testid="dc-prop-name"]')
      ?.focus();
  }, [addedSome, existingProperties.length]);

  const toggleConstraint = (constraint: string) => {
    setNewProperty({
      ...newProperty,
      constraints: newProperty.constraints?.includes(constraint)
        ? newProperty.constraints.filter((c) => c !== constraint)
        : [...(newProperty.constraints ?? []), constraint],
    });
  };

  const nameValidation = isValidObjectOrPropertyName(newProperty.name, t);

  const isDuplicateName = isDuplicatePropertyName(
    newProperty.name,
    existingProperties,
    editingProperty
  );

  const isPropertyValid = (): boolean =>
    nameValidation.isValid &&
    !isDuplicateName &&
    newProperty.logicalType !== '';

  const cancel = () => {
    setIsAddingProperty(false);
    setEditingProperty(null);
    setNewProperty({ name: '', logicalType: '', constraints: [] });
  };

  const typeLabel = (v: string) =>
    t(`dataContract.addDataContract.logicalTypes.${v}`);

  const constraintLabel = (v: string) =>
    t(
      `dataContract.addDataContract.constraints.${v.toLowerCase().replace(/\s+/g, '')}`
    );

  return (
    <motion.tr
      ref={formRef}
      className="bg-primary/5 align-top"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      data-testid="dc-prop-form"
    >
      <td className="w-8 px-1 py-3" />
      <td className="px-4 py-3">
        <Input
          type="text"
          aria-label={t('dataContract.addDataContract.labels.propertyName')}
          value={newProperty.name}
          onChange={(e) =>
            setNewProperty({ ...newProperty, name: e.target.value })
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isPropertyValid()) handleAddProperty();
          }}
          placeholder={
            t('dataContract.addDataContract.placeholders.propertyName') || ''
          }
          inputClassName="py-1.5"
          error={
            newProperty.name && !nameValidation.isValid
              ? nameValidation.errorMessage
              : newProperty.name && isDuplicateName
                ? t(
                    'dataContract.addDataContract.formValidation.propertyNameDuplicate',
                    { name: newProperty.name }
                  )
                : undefined
          }
          data-testid="dc-prop-name"
        />
      </td>
      <td className="px-4 py-3 w-[170px]">
        <Dropdown
          portal
          size="sm"
          className="w-full"
          value={newProperty.logicalType || null}
          onChange={(value) =>
            setNewProperty({ ...newProperty, logicalType: value })
          }
          options={LOGICAL_TYPES.map((type) => ({
            value: type.value,
            label: typeLabel(type.value),
          }))}
          placeholder={t('dataContract.addDataContract.labels.logicalType')}
          ariaLabel={t('dataContract.addDataContract.labels.logicalType')}
          data-testid="dc-prop-type"
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-1">
          {(newProperty.constraints ?? []).map((value) => {
            const info = AVAILABLE_CONSTRAINTS.find((c) => c.value === value);
            return (
              <span
                key={value}
                className={`inline-flex items-center gap-1 rounded-full py-0.5 pl-2 pr-1 text-xs font-medium text-white ${info?.color || 'bg-gray-400'}`}
                data-testid={`dc-prop-constraint-${value}`}
              >
                {value}
                <button
                  type="button"
                  onClick={() => toggleConstraint(value)}
                  aria-label={`${t('buttons.delete')} ${constraintLabel(value)}`}
                  className="rounded-full p-0.5 hover:bg-white/25"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            );
          })}
          <Dropdown
            portal
            size="sm"
            className="w-[150px]"
            value={null}
            onChange={toggleConstraint}
            options={AVAILABLE_CONSTRAINTS.filter(
              (c) => !newProperty.constraints?.includes(c.value)
            ).map((c) => ({ value: c.value, label: constraintLabel(c.value) }))}
            placeholder={t('dataContract.addDataContract.labels.constraints')}
            ariaLabel={t('dataContract.addDataContract.labels.constraints')}
            emptyMessage={t('dataContract.addDataContract.import.allAdded')}
            data-testid="dc-prop-constraints"
          />
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="primary"
            size="sm"
            icon={Check}
            aria-label={
              editingProperty !== null ? t('buttons.update') : t('buttons.add')
            }
            title={
              editingProperty !== null ? t('buttons.update') : t('buttons.add')
            }
            onClick={handleAddProperty}
            disabled={!isPropertyValid()}
            data-testid="dc-prop-save"
          />
          <Button
            variant="ghost"
            size="sm"
            icon={X}
            aria-label={
              addedSome
                ? t('dataContract.addDataContract.buttons.done')
                : t('buttons.cancel')
            }
            title={
              addedSome
                ? t('dataContract.addDataContract.buttons.done')
                : t('buttons.cancel')
            }
            onClick={cancel}
            data-testid="dc-prop-cancel"
          />
        </div>
      </td>
    </motion.tr>
  );
};
