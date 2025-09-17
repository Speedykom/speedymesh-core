import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus,
  Trash2,
  Database,
  TableIcon,
  Hash,
  AlertCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LOGICAL_TYPES } from '../utils/constants';
import type { Property } from '../interface';

interface DummyDataTableProps {
  dummyRows: Record<string, any>[];
  formData: { schema: { properties: Property[] } };
  dummyDataErrors: string[];
  handleDummyDataChange: (
    rowIndex: number,
    fieldName: string,
    value: any
  ) => void;
  addDummyRow: () => void;
  removeDummyRow: (index: number) => void;
}

export const DummyDataTableForm = ({
  dummyRows,
  formData,
  dummyDataErrors,
  handleDummyDataChange,
  addDummyRow,
  removeDummyRow,
}: DummyDataTableProps) => {
  const { t } = useTranslation();

  return (
    <motion.div
      className="bg-gradient-to-br from-white to-green-50 border border-green-200 rounded-xl p-4 sm:p-5 shadow-sm"
      initial={{ y: 20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: 0.1 }}
    >
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-green-100 rounded-lg">
            <TableIcon className="w-4 h-4 text-green-600" />
          </div>
          <h3 className="text-base sm:text-lg font-semibold text-gray-900">
            {t('dataContract.addDataContract.sections.sampleData')}
          </h3>
        </div>

        <motion.button
          onClick={addDummyRow}
          disabled={dummyRows.length >= 10}
          className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors w-full sm:w-auto justify-center"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          data-testid="dc-sample-add-row"
        >
          <Plus className="w-4 h-4" />
          {t('dataContract.addDataContract.buttons.addRow')}
        </motion.button>
      </div>

      {formData.schema.properties.length > 0 ? (
        <div className="bg-gradient-to-r from-green-50 to-blue-50 rounded-lg p-3 sm:p-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-full" data-testid="dc-sample-table">
              <thead>
                <tr className="border-b-2 border-primary/20">
                  {formData.schema.properties.map((prop, index) => {
                    const typeInfo = LOGICAL_TYPES.find(
                      (t) => t.value === prop.logicalType
                    );
                    const TypeIcon = typeInfo?.icon || Hash;

                    return (
                      <motion.th
                        key={prop.name}
                        className="text-left p-2 sm:p-3 font-semibold text-gray-900 min-w-[120px]"
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: index * 0.1 }}
                      >
                        <div className="flex items-center gap-2">
                          <div
                            className={`p-1 rounded ${typeInfo?.color || 'bg-gray-500'} text-white`}
                          >
                            <TypeIcon className="w-3 h-3" />
                          </div>
                          <div>
                            <div className="font-semibold text-sm sm:text-base">
                              {prop.name}
                            </div>
                            <div className="text-xs text-gray-500 font-normal">
                              {prop.logicalType.toUpperCase()}
                            </div>
                          </div>
                        </div>
                      </motion.th>
                    );
                  })}
                  {dummyRows.length > 1 && (
                    <th className="text-center p-2 sm:p-3 font-semibold text-gray-900 min-w-[80px]">
                      {t('dataContract.addDataContract.labels.actions')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                <AnimatePresence>
                  {dummyRows.map((row, rowIndex) => (
                    <motion.tr
                      key={rowIndex}
                      className="border-b border-gray-100 hover:bg-white/70 transition-colors"
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      transition={{ delay: rowIndex * 0.05 }}
                    >
                      {formData.schema.properties.map((prop) => (
                        <td key={prop.name} className="p-2">
                          <input
                            type="text"
                            value={row[prop.name] || ''}
                            onChange={(e) => {
                              handleDummyDataChange(
                                rowIndex,
                                prop.name,
                                e.target.value
                              );
                            }}
                            placeholder={t(
                              'dataContract.addDataContract.placeholders.sampleData',
                              {
                                type: prop.logicalType.toLowerCase(),
                              }
                            )}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent transition-all bg-white text-sm"
                            data-testid={`dc-sample-input-${rowIndex}-${prop.name}`}
                          />
                        </td>
                      ))}
                      {dummyRows.length > 1 && (
                        <td className="text-center p-2">
                          <motion.button
                            onClick={() => removeDummyRow(rowIndex)}
                            className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            data-testid={`dc-sample-del-row-${rowIndex}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </motion.button>
                        </td>
                      )}
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="text-center py-12 text-gray-500">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
          >
            <Database className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-4 opacity-50" />
            <p className="text-base sm:text-lg font-medium">
              {t('dataContract.addDataContract.noProperties')}
            </p>
            <p className="text-sm">
              {t('dataContract.addDataContract.defineProperties')}
            </p>
          </motion.div>
        </div>
      )}
      {dummyDataErrors.length > 0 && (
        <div
          className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg"
          data-testid="dc-sample-errors"
        >
          <div className="text-sm text-red-600">
            {dummyDataErrors.map((error, idx) => (
              <p key={idx} className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                {error}
              </p>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
};
