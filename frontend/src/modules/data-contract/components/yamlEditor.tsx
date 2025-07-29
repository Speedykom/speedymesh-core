import { useState, useEffect } from 'react';
import { Save, X, Code2, AlertTriangle, CheckCircle } from 'lucide-react';
import yaml from 'js-yaml';
import { useTranslation } from 'react-i18next';

interface YamlEditorProps {
  initialContent: string;
  onSave: (content: string) => Promise<void>;
  onCancel: () => void;
}

interface EditableFields {
  description: {
    usage: string;
    purpose: string;
    limitations: string;
  };
  status: string;
  schema: {
    name: string;
    examples: Array<Record<string, any>>;
    properties: Array<{
      name: string;
      primaryKey?: boolean;
      logicalType: string;
    }>;
  };
  physicalType: string;
}

export function YamlEditor({
  initialContent,
  onSave,
  onCancel,
}: YamlEditorProps) {
  const { t } = useTranslation();

  const [editableFields, setEditableFields] = useState<EditableFields>({
    description: {
      usage: '',
      purpose: '',
      limitations: '',
    },
    status: 'active',
    schema: {
      name: '',
      examples: [],
      properties: [],
    },
    physicalType: 'table',
  });
  const [isValid, setIsValid] = useState(true);
  const [validationError, setValidationError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    try {
      const parsed = yaml.load(initialContent) as any;
      if (parsed) {
        setEditableFields({
          description: {
            usage: parsed.description?.usage || '',
            purpose: parsed.description?.purpose || '',
            limitations: parsed.description?.limitations || '',
          },
          status: parsed.status || 'active',
          schema: {
            name: parsed.schema?.name || '',
            examples: parsed.schema?.examples || [],
            properties: parsed.schema?.properties || [],
          },
          physicalType: parsed.physicalType || 'table',
        });
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
    }
  }, [initialContent]);

  const validateFields = () => {
    if (!editableFields.description.purpose.trim()) {
      setValidationError(t('yamlEditorFields.validation.purposeRequired'));
      setIsValid(false);
      return false;
    }
    if (!editableFields.schema.name.trim()) {
      setValidationError(t('yamlEditorFields.validation.schemaNameRequired'));
      setIsValid(false);
      return false;
    }
    if (
      editableFields.schema.properties.some(
        (prop) => !prop.name.trim() || !prop.logicalType.trim()
      )
    ) {
      setValidationError(t('yamlEditorFields.validation.propertiesRequired'));
      setIsValid(false);
      return false;
    }
    setValidationError('');
    setIsValid(true);
    return true;
  };

  const handleSave = async () => {
    if (!validateFields()) return;

    setIsSaving(true);
    try {
      const originalData = yaml.load(initialContent) as any;
      const updatedData = {
        ...originalData,
        description: editableFields.description,
        status: editableFields.status,
        schema: {
          ...originalData.schema,
          name: editableFields.schema.name,
          examples: editableFields.schema.examples,
          properties: editableFields.schema.properties,
        },
        physicalType: editableFields.physicalType,
      };

      const yamlString = yaml.dump(updatedData, {
        indent: 2,
        lineWidth: -1,
        noRefs: true,
      });

      await onSave(yamlString);
    } catch (error) {
      setValidationError(
        t('yamlEditorFields.validation.saveError') + (error as Error).message
      );
      setIsValid(false);
    } finally {
      setIsSaving(false);
    }
  };

  const addProperty = () => {
    setEditableFields((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        properties: [
          ...prev.schema.properties,
          { name: '', logicalType: 'string', primaryKey: false },
        ],
      },
    }));
  };

  const removeProperty = (index: number) => {
    setEditableFields((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        properties: prev.schema.properties.filter((_, i) => i !== index),
      },
    }));
  };

  const updateProperty = (index: number, field: string, value: any) => {
    setEditableFields((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        properties: prev.schema.properties.map((prop, i) =>
          i === index ? { ...prop, [field]: value } : prop
        ),
      },
    }));
  };

  const addExample = () => {
    setEditableFields((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        examples: [...prev.schema.examples, {}],
      },
    }));
  };

  const removeExample = (index: number) => {
    setEditableFields((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        examples: prev.schema.examples.filter((_, i) => i !== index),
      },
    }));
  };

  const updateExample = (index: number, key: string, value: string) => {
    setEditableFields((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        examples: prev.schema.examples.map((example, i) =>
          i === index ? { ...example, [key]: value } : example
        ),
      },
    }));
  };

  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="bg-white rounded-xl shadow-lg border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <Code2 className="w-6 h-6 text-primary-600" />
              <h2 className="text-xl font-semibold text-gray-900">
                {t('yamlEditorFields.title')}
              </h2>
              {isValid ? (
                <div className="flex items-center text-green-600 text-sm">
                  <CheckCircle className="w-4 h-4 mr-1" />
                  {t('yamlEditorFields.status.valid')}
                </div>
              ) : (
                <div className="flex items-center text-red-600 text-sm">
                  <AlertTriangle className="w-4 h-4 mr-1" />
                  {t('yamlEditorFields.status.invalid')}
                </div>
              )}
            </div>
            <div className="flex items-center space-x-3">
              <button
                onClick={handleSave}
                disabled={!isValid || isSaving}
                className="inline-flex items-center px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-200 font-medium"
              >
                <Save className="w-4 h-4 mr-2" />
                {isSaving
                  ? t('yamlEditorFields.buttons.saving')
                  : t('yamlEditorFields.buttons.save')}
              </button>
              <button
                onClick={onCancel}
                className="inline-flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors duration-200 font-medium"
              >
                <X className="w-4 h-4 mr-2" />
                {t('yamlEditorFields.buttons.cancel')}
              </button>
            </div>
          </div>
          {validationError && (
            <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-center text-red-700 text-sm">
                <AlertTriangle className="w-4 h-4 mr-2" />
                {validationError}
              </div>
            </div>
          )}
        </div>

        <div className="p-6 space-y-8">
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b border-gray-200 pb-2">
              {t('yamlEditorFields.sections.description')}
            </h3>
            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('yamlEditorFields.fields.purpose')} *
                </label>
                <textarea
                  value={editableFields.description.purpose}
                  onChange={(e) =>
                    setEditableFields((prev) => ({
                      ...prev,
                      description: {
                        ...prev.description,
                        purpose: e.target.value,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none"
                  rows={2}
                  placeholder={t('yamlEditorFields.placeholders.purpose')}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('yamlEditorFields.fields.usage')}
                </label>
                <textarea
                  value={editableFields.description.usage}
                  onChange={(e) =>
                    setEditableFields((prev) => ({
                      ...prev,
                      description: {
                        ...prev.description,
                        usage: e.target.value,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none"
                  rows={2}
                  placeholder={t('yamlEditorFields.placeholders.usage')}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('yamlEditorFields.fields.limitations')}
                </label>
                <textarea
                  value={editableFields.description.limitations}
                  onChange={(e) =>
                    setEditableFields((prev) => ({
                      ...prev,
                      description: {
                        ...prev.description,
                        limitations: e.target.value,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 resize-none"
                  rows={2}
                  placeholder={t('yamlEditorFields.placeholders.limitations')}
                />
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b border-gray-200 pb-2">
              {t('yamlEditorFields.sections.status')}
            </h3>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('yamlEditorFields.fields.contractStatus')}
              </label>
              <select
                value={editableFields.status}
                onChange={(e) =>
                  setEditableFields((prev) => ({
                    ...prev,
                    status: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="active">
                  {t('yamlEditorFields.options.status.active')}
                </option>
                <option value="draft">
                  {t('yamlEditorFields.options.status.draft')}
                </option>
                <option value="deprecated">
                  {t('yamlEditorFields.options.status.deprecated')}
                </option>
              </select>
            </div>
          </div>
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900 border-b border-gray-200 pb-2">
              {t('yamlEditorFields.sections.schema')}
            </h3>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('yamlEditorFields.fields.schemaName')} *
              </label>
              <input
                type="text"
                value={editableFields.schema.name}
                onChange={(e) =>
                  setEditableFields((prev) => ({
                    ...prev,
                    schema: { ...prev.schema, name: e.target.value },
                  }))
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                placeholder={t('yamlEditorFields.placeholders.schemaName')}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('yamlEditorFields.fields.physicalType')}
              </label>
              <select
                value={editableFields.physicalType}
                onChange={(e) =>
                  setEditableFields((prev) => ({
                    ...prev,
                    physicalType: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
              >
                <option value="table">
                  {t('yamlEditorFields.options.physicalType.table')}
                </option>
                <option value="view">
                  {t('yamlEditorFields.options.physicalType.view')}
                </option>
                <option value="file">
                  {t('yamlEditorFields.options.physicalType.file')}
                </option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="block text-sm font-medium text-gray-700">
                  {t('yamlEditorFields.fields.properties')}
                </label>
                <button
                  onClick={addProperty}
                  className="px-3 py-1 bg-primary-100 text-primary-700 rounded-lg hover:bg-primary-200 transition-colors duration-200 text-sm font-medium"
                >
                  {t('yamlEditorFields.buttons.addProperty')}
                </button>
              </div>
              <div className="space-y-3">
                {editableFields.schema.properties.map((property, index) => (
                  <div
                    key={index}
                    className="p-4 border border-gray-200 rounded-lg bg-gray-50"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          {t('yamlEditorFields.fields.name')} *
                        </label>
                        <input
                          type="text"
                          value={property.name}
                          onChange={(e) =>
                            updateProperty(index, 'name', e.target.value)
                          }
                          className="w-full px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-primary-500 focus:border-primary-500"
                          placeholder={t(
                            'yamlEditorFields.placeholders.propertyName'
                          )}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          {t('yamlEditorFields.fields.logicalType')} *
                        </label>
                        <select
                          value={property.logicalType}
                          onChange={(e) =>
                            updateProperty(index, 'logicalType', e.target.value)
                          }
                          className="w-full px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-primary-500 focus:border-primary-500"
                        >
                          <option value="string">
                            {t('yamlEditorFields.options.logicalType.string')}
                          </option>
                          <option value="integer">
                            {t('yamlEditorFields.options.logicalType.integer')}
                          </option>
                          <option value="boolean">
                            {t('yamlEditorFields.options.logicalType.boolean')}
                          </option>
                          <option value="date">
                            {t('yamlEditorFields.options.logicalType.date')}
                          </option>
                          <option value="timestamp">
                            {t(
                              'yamlEditorFields.options.logicalType.timestamp'
                            )}
                          </option>
                          <option value="decimal">
                            {t('yamlEditorFields.options.logicalType.decimal')}
                          </option>
                        </select>
                      </div>
                      <div className="flex items-center">
                        <label className="flex items-center text-sm text-gray-600">
                          <input
                            type="checkbox"
                            checked={property.primaryKey || false}
                            onChange={(e) =>
                              updateProperty(
                                index,
                                'primaryKey',
                                e.target.checked
                              )
                            }
                            className="mr-2 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                          />
                          {t('yamlEditorFields.fields.primaryKey')}
                        </label>
                      </div>
                      <div className="flex items-center justify-end">
                        <button
                          onClick={() => removeProperty(index)}
                          className="px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200 transition-colors duration-200 text-sm"
                        >
                          {t('yamlEditorFields.buttons.remove')}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                {editableFields.schema.properties.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    {t('yamlEditorFields.messages.noProperties')}
                  </div>
                )}
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="block text-sm font-medium text-gray-700">
                  {t('yamlEditorFields.fields.examples')}
                </label>
                <button
                  onClick={addExample}
                  className="px-3 py-1 bg-primary-100 text-primary-700 rounded-lg hover:bg-primary-200 transition-colors duration-200 text-sm font-medium"
                >
                  {t('yamlEditorFields.buttons.addExample')}
                </button>
              </div>
              <div className="space-y-3">
                {editableFields.schema.examples.map((example, index) => (
                  <div
                    key={index}
                    className="p-4 border border-gray-200 rounded-lg bg-gray-50"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-medium text-gray-700">
                        {t('yamlEditorFields.labels.example', {
                          index: index + 1,
                        })}
                      </h4>
                      <button
                        onClick={() => removeExample(index)}
                        className="px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200 transition-colors duration-200 text-sm"
                      >
                        {t('yamlEditorFields.buttons.remove')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {editableFields.schema.properties.map((property) => (
                        <div key={property.name}>
                          <label className="block text-xs font-medium text-gray-600 mb-1">
                            {property.name}
                          </label>
                          <input
                            type="text"
                            value={example[property.name] || ''}
                            onChange={(e) =>
                              updateExample(
                                index,
                                property.name,
                                e.target.value
                              )
                            }
                            className="w-full px-2 py-1 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-primary-500 focus:border-primary-500"
                            placeholder={t(
                              'yamlEditorFields.placeholders.exampleValue',
                              { property: property.name }
                            )}
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {editableFields.schema.examples.length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    {t('yamlEditorFields.messages.noExamples')}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
