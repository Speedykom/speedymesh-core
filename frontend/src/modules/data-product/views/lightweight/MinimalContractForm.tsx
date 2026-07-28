import React, { useState } from 'react';
import { Select, SelectItem } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  FolderOpen,
  Loader2,
  Search,
} from 'lucide-react';
import { useListDataContractsQuery } from '@/modules/data-contract/data-contract';
import { toast } from 'react-toastify';

const INPUT_CLS =
  'w-full h-[38px] px-3 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white';

const TEXTAREA_CLS =
  'w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors resize-none bg-white';

interface MinimalContractFormProps {
  contractData: {
    name: string;
    description: { purpose: string; limitations: string; usage: string };
    schema: Array<{ name: string; type: string }>;
  };
  onChange: (contractData: any) => void;
  errors: Record<string, string>;
  isContractNameChecking?: boolean;
  existingContractId?: string;
  onSelectExistingContract?: (id: string | null) => void;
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

type Mode = 'create' | 'existing';

const MinimalContractForm: React.FC<MinimalContractFormProps> = ({
  contractData,
  onChange,
  errors,
  isContractNameChecking,
  existingContractId,
  onSelectExistingContract,
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(
    existingContractId ? 'existing' : 'create'
  );
  const [newField, setNewField] = useState({ name: '', type: 'String' });
  const [editingIndex, setEditingIndex] = useState(-1);
  const [contractSearch, setContractSearch] = useState('');

  const { data: contractsList, isLoading: isContractsLoading } =
    useListDataContractsQuery(
      { searchName: '', active: true },
      { skip: mode !== 'existing' }
    );

  const handleContractChange = (key: string, value: any) => {
    onChange({ ...contractData, [key]: value });
  };

  const switchMode = (next: Mode) => {
    setMode(next);
    if (next === 'create') {
      onSelectExistingContract?.(null);
    } else {
      onSelectExistingContract?.(existingContractId ?? null);
    }
  };

  const handleAddField = () => {
    if (!newField.name.trim()) return;
    if (contractData.schema.some((f) => f.name === newField.name.trim())) {
      toast.error(
        t(
          'lightweightProduct.contractStep.duplicateFieldName',
          'A field with this name already exists'
        )
      );
      return;
    }
    handleContractChange('schema', [
      ...contractData.schema,
      { name: newField.name.trim(), type: newField.type },
    ]);
    setNewField({ name: '', type: 'String' });
  };

  const handleEditField = (index: number) => {
    setEditingIndex(index);
    setNewField({ ...contractData.schema[index] });
  };

  const handleSaveEdit = () => {
    if (!newField.name.trim() || editingIndex === -1) return;
    const isDuplicate = contractData.schema.some(
      (f, i) => i !== editingIndex && f.name === newField.name.trim()
    );
    if (isDuplicate) {
      toast.error(
        t(
          'lightweightProduct.contractStep.duplicateFieldName',
          'A field with this name already exists'
        )
      );
      return;
    }
    const updated = [...contractData.schema];
    updated[editingIndex] = { name: newField.name.trim(), type: newField.type };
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
      {/* Mode toggle */}
      <div>
        <label className="block text-[13px] font-medium text-[#0B0B0B] mb-2">
          {t('lightweightProduct.contractStep.modeLabel', 'Data Contract')}
        </label>
        <div className="grid grid-cols-2 gap-3">
          {[
            {
              id: 'create' as Mode,
              Icon: Plus,
              label: t(
                'lightweightProduct.contractStep.createNew',
                'Create new contract'
              ),
              sub: t(
                'lightweightProduct.contractStep.createNewSub',
                'Define schema inline'
              ),
            },
            {
              id: 'existing' as Mode,
              Icon: FolderOpen,
              label: t(
                'lightweightProduct.contractStep.useExisting',
                'Use existing contract'
              ),
              sub: t(
                'lightweightProduct.contractStep.useExistingSub',
                'Select from your contracts'
              ),
            },
          ].map(({ id, Icon, label, sub }) => (
            <button
              key={id}
              type="button"
              onClick={() => switchMode(id)}
              className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                mode === id
                  ? 'border-[#56A09A] bg-[#56A09A]/5'
                  : 'border-[#EBE6E8] bg-white hover:border-[#56A09A]/40 hover:bg-[#FAFAFA]'
              }`}
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${mode === id ? 'bg-[#56A09A]/15 text-[#56A09A]' : 'bg-[#F3F4F6] text-[#717171]'}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p
                  className={`text-[13px] font-semibold leading-5 ${mode === id ? 'text-[#56A09A]' : 'text-[#0B0B0B]'}`}
                >
                  {label}
                </p>
                <p className="text-[11px] text-[#717171] leading-4 mt-0.5">
                  {sub}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Select existing */}
      {mode === 'existing' && (
        <div>
          <label className="block text-[13px] font-medium text-[#0B0B0B] mb-1.5">
            {t(
              'lightweightProduct.contractStep.selectExisting',
              'Select Data Contract'
            )}{' '}
            <span className="text-red-500">*</span>
          </label>

          {isContractsLoading ? (
            <div className="flex items-center gap-2 py-4 text-[13px] text-[#717171]">
              <div className="w-4 h-4 border-2 border-[#56A09A] border-t-transparent rounded-full animate-spin" />
              {t('common.loading')}
            </div>
          ) : (
            <>
              {/* Search */}
              <div className="relative mb-2">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9ca3af] pointer-events-none" />
                <input
                  type="text"
                  value={contractSearch}
                  onChange={(e) => setContractSearch(e.target.value)}
                  placeholder={t(
                    'lightweightProduct.contractStep.searchPlaceholder',
                    'Search contracts...'
                  )}
                  className="w-full pl-9 pr-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56A09A]/20 focus:border-[#56A09A] transition-colors bg-white"
                />
              </div>

              {/* Contract list */}
              <div
                className="space-y-1.5 max-h-52 overflow-y-auto pr-0.5"
                data-testid="existing-contract-select"
              >
                {(() => {
                  const filtered = (contractsList ?? []).filter((c: any) =>
                    c.name.toLowerCase().includes(contractSearch.toLowerCase())
                  );
                  if (!filtered.length) {
                    return (
                      <p className="text-[13px] text-[#717171] py-4 text-center">
                        {t(
                          'lightweightProduct.contractStep.noResults',
                          'No contracts found'
                        )}
                      </p>
                    );
                  }
                  return filtered.map((c: any) => {
                    const isSelected = existingContractId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          onSelectExistingContract?.(isSelected ? null : c.id)
                        }
                        className={`w-full text-left px-4 py-3 rounded-[8px] border transition-all ${
                          isSelected
                            ? 'border-[#56A09A] bg-[#56A09A]/5'
                            : 'border-[#EBE6E8] hover:border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p
                              className={`text-[13px] font-medium truncate ${isSelected ? 'text-[#56A09A]' : 'text-[#0B0B0B]'}`}
                            >
                              {c.name}
                            </p>
                            {c.description?.purpose && (
                              <p className="text-[12px] text-[#717171] mt-0.5 line-clamp-1">
                                {c.description.purpose}
                              </p>
                            )}
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[#56A09A] flex-shrink-0" />
                          )}
                        </div>
                      </button>
                    );
                  });
                })()}
              </div>
            </>
          )}

          {errors.existingContract && (
            <p className="mt-1 text-[12px] text-red-500">
              {errors.existingContract}
            </p>
          )}
        </div>
      )}

      {/* Create new */}
      {mode === 'create' && (
        <>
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
                className={`${INPUT_CLS} pl-9 ${errors.contractName ? 'border-red-400 focus:border-red-400 focus:ring-red-200' : ''} ${isContractNameChecking ? 'pr-9' : ''}`}
                data-testid="contract-name-input"
              />
              {isContractNameChecking && (
                <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#717171] animate-spin" />
              )}
            </div>
            {errors.contractName && (
              <p className="mt-1 text-[12px] text-red-500">
                {errors.contractName}
              </p>
            )}
          </div>

          {/* Description */}
          <div className="space-y-3">
            <p className="text-[13px] font-medium text-[#0B0B0B]">
              {t('lightweightProduct.productStep.description')}{' '}
              <span className="text-red-500">*</span>
            </p>
            {(
              [
                {
                  key: 'purpose' as const,
                  errorKey: 'contractPurpose',
                  label: t('dataContract.addDataContract.labels.purpose'),
                  placeholder: t(
                    'dataProduct.add.descriptionPurposePlaceholder'
                  ),
                },
                {
                  key: 'limitations' as const,
                  errorKey: 'contractLimitations',
                  label: t('dataContract.addDataContract.labels.limitations'),
                  placeholder: t(
                    'dataProduct.add.descriptionLimitationsPlaceholder'
                  ),
                },
                {
                  key: 'usage' as const,
                  errorKey: 'contractUsage',
                  label: t('dataContract.addDataContract.labels.usage'),
                  placeholder: t('dataProduct.add.descriptionUsagePlaceholder'),
                },
              ] as const
            ).map((field) => (
              <div key={field.key}>
                <label className="block text-[12px] font-medium text-[#717171] mb-1">
                  {field.label}
                  <span className="text-red-500 ml-0.5">*</span>
                </label>
                <textarea
                  value={contractData.description?.[field.key] || ''}
                  onChange={(e) =>
                    handleContractChange('description', {
                      ...contractData.description,
                      [field.key]: e.target.value,
                    })
                  }
                  placeholder={field.placeholder}
                  rows={field.key === 'purpose' ? 3 : 2}
                  className={`${TEXTAREA_CLS} ${errors[field.errorKey] ? 'border-red-400 focus:border-red-400 focus:ring-red-200' : ''}`}
                />
                {errors[field.errorKey] && (
                  <p className="mt-1 text-[12px] text-red-500">
                    {errors[field.errorKey]}
                  </p>
                )}
              </div>
            ))}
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

            <div className="space-y-1.5 mb-3" data-testid="schema-list">
              {contractData.schema.length > 0 ? (
                contractData.schema.map((field, index) => (
                  <div
                    key={field.name}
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
                  onClick={
                    editingIndex === -1 ? handleAddField : handleSaveEdit
                  }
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
        </>
      )}
    </div>
  );
};

export default MinimalContractForm;
