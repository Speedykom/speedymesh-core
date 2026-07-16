import React, { useState } from 'react';
import { Select, SelectItem } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { FileText, Plus, Trash2, Pencil, Check, X } from 'lucide-react';

const INPUT_CLS =
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white';

interface MinimalContractFormProps {
  contractData: {
    name: string;
    schema: Array<{ name: string; type: string }>;
  };
  onChange: (contractData: any) => void;
  errors: Record<string, string>;
}

const DATA_TYPES = [
  'String',
  'Integer',
  'Float',
  'Boolean',
  'Date',
  'DateTime',
  'Array',
  'Object',
  'Bigint',
];

const MinimalContractForm: React.FC<MinimalContractFormProps> = ({
  contractData,
  onChange,
  errors,
}) => {
  const { t } = useTranslation();
  const [newField, setNewField] = useState({ name: '', type: 'String' });
  const [editingIndex, setEditingIndex] = useState(-1);

  const handleContractChange = (key: string, value: any) => {
    onChange({ ...contractData, [key]: value });
  };

  const handleAddField = () => {
    if (!newField.name.trim()) return;
    handleContractChange('schema', [...contractData.schema, { ...newField }]);
    setNewField({ name: '', type: 'String' });
  };

  const handleEditField = (index: number) => {
    setEditingIndex(index);
    setNewField({ ...contractData.schema[index] });
  };

  const handleSaveEdit = () => {
    if (!newField.name.trim() || editingIndex === -1) return;
    const updated = [...contractData.schema];
    updated[editingIndex] = { ...newField };
    handleContractChange('schema', updated);
    setEditingIndex(-1);
    setNewField({ name: '', type: 'String' });
  };

  const handleCancelEdit = () => {
    setEditingIndex(-1);
    setNewField({ name: '', type: 'String' });
  };

  const handleDeleteField = (index: number) => {
    handleContractChange(
      'schema',
      contractData.schema.filter((_, i) => i !== index)
    );
  };

  return (
    <div className="space-y-5" data-testid="contract-step">
      {/* Contract Name */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
          {t('lightweightProduct.contractStep.contractName')}{' '}
          <span className="text-red-500">*</span>
        </label>
        <div className="relative">
          <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#717171]" />
          <input
            type="text"
            value={contractData.name}
            onChange={(e) => handleContractChange('name', e.target.value)}
            placeholder={t(
              'lightweightProduct.contractStep.contractNamePlaceholder'
            )}
            className={`${INPUT_CLS} pl-9`}
            data-testid="contract-name-input"
          />
        </div>
        {errors.contractName && (
          <p className="mt-1 text-[12px] text-red-500">{errors.contractName}</p>
        )}
      </div>

      {/* Schema fields */}
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <label className="text-[13px] font-medium text-[#0B0B0B]">
            {t('lightweightProduct.contractStep.schema')}{' '}
            <span className="text-red-500">*</span>
          </label>
          {contractData.schema.length > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#56A09A]/10 text-[#56A09A]">
              {contractData.schema.length}
            </span>
          )}
        </div>

        {/* Field list */}
        <div className="space-y-1.5 mb-3" data-testid="schema-list">
          {contractData.schema.length > 0 ? (
            contractData.schema.map((field, index) => (
              <div
                key={index}
                className={`flex items-center justify-between px-3 py-2.5 rounded-[8px] border transition-colors ${
                  editingIndex === index
                    ? 'border-[#56A09A] bg-[#56A09A]/5'
                    : 'border-[#EBE6E8] bg-white'
                }`}
              >
                <div>
                  <p className="text-[13px] font-medium text-[#0B0B0B]">
                    {field.name}
                  </p>
                  <p className="text-[11px] text-[#717171]">{field.type}</p>
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => handleEditField(index)}
                    className="p-1.5 text-[#717171] hover:text-[#56A09A] transition-colors"
                    data-testid={`schema-edit-${index}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteField(index)}
                    className="p-1.5 text-[#717171] hover:text-red-500 transition-colors"
                    data-testid={`schema-delete-${index}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="text-center py-6 border border-dashed border-[#EBE6E8] rounded-[8px]">
              <p className="text-[13px] text-[#717171]">
                {t('lightweightProduct.contractStep.noFields')}
              </p>
            </div>
          )}
        </div>

        {errors.schema && (
          <p className="mb-2 text-[12px] text-red-500">{errors.schema}</p>
        )}

        {/* Add / Edit field form */}
        <div className="px-4 py-4 bg-[#FAFAFA] border border-[#EBE6E8] rounded-[8px]">
          <p className="text-[12px] font-medium text-[#717171] mb-3">
            {editingIndex === -1
              ? t('lightweightProduct.contractStep.addField')
              : t('lightweightProduct.contractStep.editField')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={newField.name}
              onChange={(e) =>
                setNewField({ ...newField, name: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newField.name.trim()) {
                  e.preventDefault();
                  editingIndex === -1 ? handleAddField() : handleSaveEdit();
                }
              }}
              placeholder={t('lightweightProduct.contractStep.fieldName')}
              className={INPUT_CLS}
              data-testid="schema-field-name-input"
            />
            <Select
              value={newField.type}
              onValueChange={(value) =>
                setNewField({ ...newField, type: value })
              }
              data-testid="schema-field-type-select"
            >
              {DATA_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {type}
                </SelectItem>
              ))}
            </Select>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            {editingIndex !== -1 && (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-[#717171] border border-[#EBE6E8] rounded-[6px] hover:border-[#0B0B0B]/20 transition-colors"
                data-testid="schema-cancel-edit"
              >
                <X className="w-3.5 h-3.5" />
                {t('common.cancel')}
              </button>
            )}
            <button
              type="button"
              onClick={editingIndex === -1 ? handleAddField : handleSaveEdit}
              disabled={!newField.name.trim()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-[6px] transition-colors ${
                newField.name.trim()
                  ? 'bg-[#56A09A] text-white hover:bg-[#4a8f89]'
                  : 'bg-[#EBE6E8] text-[#717171] cursor-not-allowed'
              }`}
              data-testid="schema-add-or-save"
            >
              {editingIndex === -1 ? (
                <Plus className="w-3.5 h-3.5" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              {editingIndex === -1 ? t('common.add') : t('common.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MinimalContractForm;
