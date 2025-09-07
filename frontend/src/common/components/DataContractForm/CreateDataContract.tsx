import { Card, Select, SelectItem, Textarea, TextInput } from '@tremor/react';
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Plus, X, Database, FileText, Settings } from 'lucide-react';
import { toast } from 'react-toastify';
import type {
  TransformedDataContract,
  YamlSchema,
} from '@/modules/data-contract/interface';

export default function CreateContractStep({
  submitTrigger,
  onSubmit,
}: {
  submitTrigger: number;
  onSubmit: (payload: Partial<TransformedDataContract>) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const [models, setModels] = useState<Array<number>>([1]);
  const [contractName, setContractName] = useState<string>('');
  const [contractDescription, setContractDescription] = useState<string>('');
  const [fieldName, setFieldName] = useState<string>('');
  const [fieldType, setFieldType] = useState<string>('varchar');

  function addModel() {
    setModels([...models, models.length + 1]);
  }

  function deleteModel(id: number) {
    setModels(models.filter((e) => e !== id));
  }

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 },
  };

  // Build and submit payload when parent triggers a submit
  useEffect(() => {
    if (submitTrigger === 0) return;
    // Minimal validation
    if (!contractName || !fieldName) {
      toast.error(t('createDataContract.validationError'));
      return;
    }
    const yamlSchema: YamlSchema = {
      name: contractName,
      physicalType: 'table',
      properties: [
        {
          name: fieldName,
          logicalType:
            fieldType === 'number'
              ? 'integer'
              : fieldType === 'boolean'
                ? 'boolean'
                : fieldType === 'date'
                  ? 'timestamp'
                  : 'string',
        },
      ],
      example: [],
      quality: [],
    };
    const payload: Partial<TransformedDataContract> = {
      apiVersion: '1.0.0',
      kind: 'DataContract',
      name: contractName,
      version: '0.0.1',
      description: {
        purpose: contractDescription,
        limitations: '',
        usage: '',
      },
      status: 'active',
      team: [],
      schema: yamlSchema,
      servers: [],
    };
    Promise.resolve(onSubmit(payload));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitTrigger]);

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="h-full flex flex-col"
    >
      <motion.div
        className="flex-shrink-0 space-y-3 mb-4"
        variants={itemVariants}
      >
        <div className="text-center py-4 bg-gradient-to-r from-primary-50 to-primary-100 rounded-xl">
          <div className="flex items-center justify-center mb-2">
            <div className="p-2 bg-primary-200 rounded-full">
              <Database className="w-5 h-5 text-primary-700" />
            </div>
          </div>
          <h1 className="font-semibold text-base text-primary-900 mb-1">
            {t('createProduct.createTitle')}
          </h1>
          <p className="text-primary-700 text-xs">
            {t('createProduct.createDesc')}
          </p>
        </div>
      </motion.div>

      <div className="flex-1 overflow-y-auto">
        <motion.div className="space-y-4" variants={itemVariants}>
          <motion.button
            onClick={addModel}
            className="flex items-center space-x-2 px-3 py-2 text-sm text-primary-700 border-2 border-primary-300 hover:border-primary-400 bg-transparent hover:bg-primary-50 rounded-lg transition-all duration-200 font-medium"
            whileHover={{ scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
          >
            <Plus className="w-4 h-4" />
            <span>{t('createProduct.addModel')}</span>
          </motion.button>

          <AnimatePresence>
            {models.map((e: number, index: number) => (
              <motion.div
                key={e}
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -20 }}
                transition={{ delay: index * 0.1 }}
              >
                <Card className="w-full p-4 relative border-primary-200 hover:border-primary-300 transition-colors duration-200">
                  <motion.button
                    className="absolute top-3 right-3 p-1 text-gray-400 hover:text-red-500 transition-colors duration-200"
                    onClick={() => deleteModel(e)}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                  >
                    <X className="w-4 h-4" />
                  </motion.button>

                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <div className="flex items-center space-x-2">
                          <FileText className="w-4 h-4 text-primary-600" />
                          <p className="font-semibold text-sm text-gray-700">
                            {t('createProduct.modelLabel')}
                          </p>
                        </div>
                        <TextInput
                          placeholder={t('createProduct.placeholderTable')}
                          className="transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                          value={contractName}
                          onChange={(e) => setContractName(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center space-x-2">
                          <Settings className="w-4 h-4 text-primary-600" />
                          <p className="font-semibold text-sm text-gray-700">
                            Type
                          </p>
                        </div>
                        <div className="p-2 bg-gray-50 rounded-lg border">
                          <div className="text-gray-600 text-xs font-medium">
                            Postgres Table (By Default)
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center space-x-2">
                        <FileText className="w-4 h-4 text-primary-600" />
                        <p className="font-semibold text-sm text-gray-700">
                          {t('createProduct.DescLabel')}
                        </p>
                      </div>
                      <Textarea
                        placeholder={t('createProduct.placeholderDescNewData')}
                        className="transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                        rows={2}
                        value={contractDescription}
                        onChange={(e) => setContractDescription(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center space-x-2">
                        <Database className="w-4 h-4 text-primary-600" />
                        <p className="font-semibold text-sm text-gray-700">
                          {t('createProduct.FieldsLabel')}
                        </p>
                      </div>
                      <Card className="p-3 bg-gray-50 border-gray-200">
                        <div className="space-y-3">
                          <div className="grid grid-cols-3 gap-2">
                            <TextInput
                              className="transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                              placeholder={t('createProduct.placeholderField')}
                              value={fieldName}
                              onChange={(e) => setFieldName(e.target.value)}
                            />
                            <Select
                              className="transition-all duration-200 hover:border-primary-300"
                              placeholder={t(
                                'createProduct.placeholderSelectFieldType'
                              )}
                              value={fieldType}
                              onValueChange={(v) => setFieldType(v)}
                            >
                              <SelectItem value="varchar">varchar</SelectItem>
                              <SelectItem value="number">number</SelectItem>
                              <SelectItem value="boolean">boolean</SelectItem>
                              <SelectItem value="date">date</SelectItem>
                            </Select>
                            <TextInput
                              className="transition-all duration-200 hover:border-primary-300 focus:border-primary-500"
                              placeholder={t('createProduct.placeholderS3Path')}
                            />
                          </div>

                          <div className="flex justify-end">
                            <motion.button
                              className="flex items-center space-x-1 px-2 py-1 text-xs text-primary-700 border border-primary-300 hover:border-primary-400 bg-transparent hover:bg-primary-50 rounded-lg transition-all duration-200 font-medium"
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                            >
                              <Plus className="w-3 h-3" />
                              <span>{t('createProduct.addField')}</span>
                            </motion.button>
                          </div>
                        </div>
                      </Card>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      </div>
    </motion.div>
  );
}
