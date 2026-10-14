import React, { useState } from 'react';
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
import { InlineLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';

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
  const [fieldError, setFieldError] = useState('');

  const { data: contractsList, isLoading: isContractsLoading } =
    useListDataContractsQuery(
      { searchName: '', active: true, owned: true },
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
      setFieldError(
        t(
          'lightweightProduct.contractStep.duplicateFieldName',
          'A field with this name already exists'
        )
      );
      return;
    }
    setFieldError('');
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
      setFieldError(
        t(
          'lightweightProduct.contractStep.duplicateFieldName',
          'A field with this name already exists'
        )
      );
      return;
    }
    setFieldError('');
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
        <label className="block text-[13px] font-medium text-ink mb-2">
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
                  ? 'border-primary bg-primary/5'
                  : 'border-hairline bg-white hover:border-primary/40 hover:bg-neutral-50'
              }`}
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${mode === id ? 'bg-primary/15 text-primary' : 'bg-gray-100 text-muted'}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <p
                  className={`text-[13px] font-semibold leading-5 ${mode === id ? 'text-primary' : 'text-ink'}`}
                >
                  {label}
                </p>
                <p className="text-[11px] text-muted leading-4 mt-0.5">{sub}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Select existing */}
      {mode === 'existing' && (
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1.5">
            {t(
              'lightweightProduct.contractStep.selectExisting',
              'Select Data Contract'
            )}{' '}
            <span className="text-red-500">*</span>
          </label>

          {isContractsLoading ? (
            <div className="py-4">
              <InlineLoader label={t('common.loading')} />
            </div>
          ) : (
            <>
              {/* Search */}
              <Input
                type="text"
                className="mb-2"
                value={contractSearch}
                onChange={(e) => setContractSearch(e.target.value)}
                placeholder={t(
                  'lightweightProduct.contractStep.searchPlaceholder',
                  'Search contracts...'
                )}
                leadingIcon={<Search className="w-4 h-4" />}
              />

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
                      <p className="text-[13px] text-muted py-4 text-center">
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
                            ? 'border-primary bg-primary/5'
                            : 'border-hairline hover:border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p
                              className={`text-[13px] font-medium truncate ${isSelected ? 'text-primary' : 'text-ink'}`}
                            >
                              {c.name}
                            </p>
                            {c.description?.purpose && (
                              <p className="text-[12px] text-muted mt-0.5 line-clamp-1">
                                {c.description.purpose}
                              </p>
                            )}
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-primary flex-shrink-0" />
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
          <Input
            type="text"
            label={t('lightweightProduct.contractStep.contractName')}
            required
            value={contractData.name}
            onChange={(e) => handleContractChange('name', e.target.value)}
            placeholder={t(
              'lightweightProduct.contractStep.contractNamePlaceholder'
            )}
            leadingIcon={<FileText className="w-4 h-4" />}
            trailingIcon={
              isContractNameChecking && (
                <Loader2 className="w-4 h-4 animate-spin" />
              )
            }
            error={errors.contractName}
            data-testid="contract-name-input"
          />

          {/* Description */}
          <div className="space-y-3">
            <p className="text-[13px] font-medium text-ink">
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
              <Textarea
                key={field.key}
                label={field.label}
                required
                value={contractData.description?.[field.key] || ''}
                onChange={(e) =>
                  handleContractChange('description', {
                    ...contractData.description,
                    [field.key]: e.target.value,
                  })
                }
                placeholder={field.placeholder}
                rows={field.key === 'purpose' ? 3 : 2}
                error={errors[field.errorKey]}
              />
            ))}
          </div>

          {/* Schema fields */}
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <label className="text-[13px] font-medium text-ink">
                {t('lightweightProduct.contractStep.schema')}{' '}
                <span className="text-red-500">*</span>
              </label>
              {contractData.schema.length > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary">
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
                        ? 'border-primary bg-primary/5'
                        : 'border-hairline bg-white'
                    }`}
                  >
                    <div>
                      <p className="text-[13px] font-medium text-ink">
                        {field.name}
                      </p>
                      <p className="text-[11px] text-muted">{field.type}</p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Pencil}
                        aria-label={t('buttons.edit')}
                        onClick={() => handleEditField(index)}
                        data-testid={`schema-edit-${index}`}
                      />
                      <Button
                        variant="ghost-danger"
                        size="sm"
                        icon={Trash2}
                        aria-label={t('buttons.delete')}
                        onClick={() => handleDeleteField(index)}
                        data-testid={`schema-delete-${index}`}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-6 border border-dashed border-hairline rounded-[8px]">
                  <p className="text-[13px] text-muted">
                    {t('lightweightProduct.contractStep.noFields')}
                  </p>
                </div>
              )}
            </div>

            {errors.schema && (
              <p className="mb-2 text-[12px] text-red-500">{errors.schema}</p>
            )}

            <div className="px-4 py-4 bg-neutral-50 border border-hairline rounded-[8px]">
              <p className="text-[12px] font-medium text-muted mb-3">
                {editingIndex === -1
                  ? t('lightweightProduct.contractStep.addField')
                  : t('lightweightProduct.contractStep.editField')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="text"
                  value={newField.name}
                  onChange={(e) => {
                    setNewField({ ...newField, name: e.target.value });
                    if (fieldError) setFieldError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newField.name.trim()) {
                      e.preventDefault();
                      editingIndex === -1 ? handleAddField() : handleSaveEdit();
                    }
                  }}
                  placeholder={t('lightweightProduct.contractStep.fieldName')}
                  error={fieldError}
                  data-testid="schema-field-name-input"
                />
                <Dropdown
                  value={newField.type || null}
                  onChange={(value) =>
                    setNewField({ ...newField, type: value })
                  }
                  data-testid="schema-field-type-select"
                  options={DATA_TYPES.map((type) => ({
                    value: type,
                    label: type,
                  }))}
                />
              </div>
              <div className="mt-3 flex justify-end gap-2">
                {editingIndex !== -1 && (
                  <Button
                    variant="neutral"
                    size="sm"
                    icon={X}
                    onClick={handleCancelEdit}
                    data-testid="schema-cancel-edit"
                  >
                    {t('buttons.cancel')}
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  icon={editingIndex === -1 ? Plus : Check}
                  onClick={
                    editingIndex === -1 ? handleAddField : handleSaveEdit
                  }
                  disabled={!newField.name.trim()}
                  data-testid="schema-add-or-save"
                >
                  {editingIndex === -1 ? t('buttons.add') : t('buttons.save')}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MinimalContractForm;
