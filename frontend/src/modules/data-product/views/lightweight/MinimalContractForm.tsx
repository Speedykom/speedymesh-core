import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { TextInput, Select, SelectItem, Card, Button } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { FileText, Plus, Trash2, Save, Zap } from 'lucide-react';

interface MinimalContractFormProps {
  contractData: {
    name: string;
    schema: Array<{ name: string; type: string }>;
  };
  onChange: (contractData: any) => void;
  errors: Record<string, string>;
}

const MinimalContractForm: React.FC<MinimalContractFormProps> = ({
  contractData,
  onChange,
  errors,
}) => {
  const { t } = useTranslation();
  const [newField, setNewField] = useState({ name: '', type: 'String' });
  const [editingIndex, setEditingIndex] = useState(-1);

  const dataTypes = [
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

  const handleContractChange = (key: string, value: any) => {
    onChange({
      ...contractData,
      [key]: value,
    });
  };

  const handleAddField = () => {
    if (!newField.name.trim()) return;

    const updatedSchema = [...contractData.schema, { ...newField }];
    handleContractChange('schema', updatedSchema);
    setNewField({ name: '', type: 'String' });
  };

  const handleEditField = (index: number) => {
    setEditingIndex(index);
    setNewField({ ...contractData.schema[index] });
  };

  const handleSaveEdit = () => {
    if (!newField.name.trim() || editingIndex === -1) return;

    const updatedSchema = [...contractData.schema];
    updatedSchema[editingIndex] = { ...newField };
    handleContractChange('schema', updatedSchema);
    setEditingIndex(-1);
    setNewField({ name: '', type: 'String' });
  };

  const handleCancelEdit = () => {
    setEditingIndex(-1);
    setNewField({ name: '', type: 'String' });
  };

  const handleDeleteField = (index: number) => {
    const updatedSchema = contractData.schema.filter((_, i) => i !== index);
    handleContractChange('schema', updatedSchema);
  };

  return (
    <div className="space-y-6" data-testid="contract-step">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
      >
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-2 flex items-center">
            <Zap className="w-5 h-5 text-yellow-500 mr-2" />
            {t('lightweightProduct.contractStep.title')}
          </h2>
          <p className="text-gray-600">
            {t('lightweightProduct.contractStep.description')}
          </p>
        </div>

        <Card className="p-6">
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('lightweightProduct.contractStep.contractName')}
                <span className="text-red-500 ml-1">*</span>
              </label>
              <TextInput
                placeholder={t(
                  'lightweightProduct.contractStep.contractNamePlaceholder'
                )}
                value={contractData.name}
                onChange={(e) => handleContractChange('name', e.target.value)}
                className="transition-all duration-200 hover:border-primary-300"
                icon={FileText}
                data-testid="contract-name-input"
              />
              {errors.contractName && (
                <motion.p
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-red-500 text-xs mt-1"
                >
                  {errors.contractName}
                </motion.p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-sm font-medium text-gray-700">
                  {t('lightweightProduct.contractStep.schema')}
                  <span className="text-red-500 ml-1">*</span>
                </label>
              </div>

              {/* Schema fields list */}
              <div className="mb-4 space-y-2" data-testid="schema-list">
                {contractData.schema.length > 0 ? (
                  contractData.schema.map((field, index) => (
                    <div
                      key={index}
                      className={`flex items-center justify-between p-3 rounded-lg border ${
                        editingIndex === index
                          ? 'border-primary-300 bg-primary-50'
                          : 'border-gray-200'
                      }`}
                    >
                      <div className="flex-1">
                        <p className="font-medium text-sm">{field.name}</p>
                        <p className="text-xs text-gray-500">{field.type}</p>
                      </div>
                      <div className="flex space-x-2">
                        <button
                          onClick={() => handleEditField(index)}
                          className="p-1 text-gray-500 hover:text-primary-600"
                          data-testid={`schema-edit-${index}`}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            className="h-4 w-4"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                            />
                          </svg>
                        </button>
                        <button
                          onClick={() => handleDeleteField(index)}
                          className="p-1 text-gray-500 hover:text-red-600"
                          data-testid={`schema-delete-${index}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-4 border border-dashed border-gray-300 rounded-lg">
                    <p className="text-gray-500 text-sm">
                      {t('lightweightProduct.contractStep.noFields')}
                    </p>
                  </div>
                )}
              </div>

              {errors.schema && (
                <motion.p
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="text-red-500 text-xs mb-2"
                >
                  {errors.schema}
                </motion.p>
              )}

              {/* Add/Edit field form */}
              <div className="bg-gray-50 p-4 rounded-lg border border-gray-200">
                <h4 className="text-sm font-medium text-gray-700 mb-3">
                  {editingIndex === -1
                    ? t('lightweightProduct.contractStep.addField')
                    : t('lightweightProduct.contractStep.editField')}
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <TextInput
                    placeholder={t('lightweightProduct.contractStep.fieldName')}
                    value={newField.name}
                    onChange={(e) =>
                      setNewField({ ...newField, name: e.target.value })
                    }
                    data-testid="schema-field-name-input"
                  />
                  <Select
                    value={newField.type}
                    onValueChange={(value) =>
                      setNewField({ ...newField, type: value })
                    }
                    data-testid="schema-field-type-select"
                  >
                    {dataTypes.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type}
                      </SelectItem>
                    ))}
                  </Select>
                </div>
                <div className="mt-3 flex justify-end space-x-2">
                  {editingIndex !== -1 && (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={handleCancelEdit}
                      icon={Trash2}
                      data-testid="schema-cancel-edit"
                    >
                      {t('common.cancel')}
                    </Button>
                  )}
                  <Button
                    size="xs"
                    onClick={
                      editingIndex === -1 ? handleAddField : handleSaveEdit
                    }
                    icon={editingIndex === -1 ? Plus : Save}
                    data-testid="schema-add-or-save"
                  >
                    {editingIndex === -1 ? t('common.add') : t('common.save')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </Card>

        <div className="mt-6 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <Zap className="h-5 w-5 text-yellow-400" />
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">
                {t('lightweightProduct.contractStep.tipTitle')}
              </h3>
              <div className="mt-2 text-sm text-yellow-700">
                <p>{t('lightweightProduct.contractStep.tipDescription')}</p>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default MinimalContractForm;
