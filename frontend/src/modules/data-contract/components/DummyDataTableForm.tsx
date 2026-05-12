import { AnimatePresence, motion } from 'framer-motion';
import { Plus, X, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-700">
          {t('dataContract.addDataContract.sections.sampleData')}
        </p>
        <button
          onClick={addDummyRow}
          disabled={dummyRows.length >= 10}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-primary border border-primary rounded-md hover:bg-primary hover:text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          data-testid="dc-sample-add-row"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('dataContract.addDataContract.buttons.addRow')}
        </button>
      </div>

      {formData.schema.properties.length > 0 ? (
        <div
          className="border border-gray-200 rounded-lg overflow-hidden"
          data-testid="dc-sample-table"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {formData.schema.properties.map((prop) => (
                    <th
                      key={prop.name}
                      className="text-left px-4 py-3 font-medium text-gray-600 whitespace-nowrap min-w-[140px]"
                    >
                      {prop.name}{' '}
                      <span className="font-normal text-gray-400">
                        ({prop.logicalType.toUpperCase()})
                      </span>
                    </th>
                  ))}
                  <th className="px-4 py-3 font-medium text-gray-600 text-center w-16">
                    {t('dataContract.addDataContract.labels.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                <AnimatePresence>
                  {dummyRows.map((row, rowIndex) => (
                    <motion.tr
                      key={rowIndex}
                      className="hover:bg-gray-50 transition-colors"
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ duration: 0.15 }}
                    >
                      {formData.schema.properties.map((prop) => (
                        <td key={prop.name} className="px-4 py-2">
                          <input
                            type="text"
                            value={row[prop.name] || ''}
                            onChange={(e) =>
                              handleDummyDataChange(
                                rowIndex,
                                prop.name,
                                e.target.value
                              )
                            }
                            placeholder={t(
                              'dataContract.addDataContract.placeholders.sampleData',
                              { type: prop.logicalType.toLowerCase() }
                            )}
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all"
                            data-testid={`dc-sample-input-${rowIndex}-${prop.name}`}
                          />
                        </td>
                      ))}
                      <td className="px-4 py-2 text-center">
                        <button
                          onClick={() => removeDummyRow(rowIndex)}
                          className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                          data-testid={`dc-sample-del-row-${rowIndex}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="border border-dashed border-gray-300 rounded-lg p-6 text-center text-sm text-gray-500">
          {t('dataContract.addDataContract.defineProperties')}
        </div>
      )}

      {dummyDataErrors.length > 0 && (
        <div
          className="p-3 bg-red-50 border border-red-200 rounded-lg"
          data-testid="dc-sample-errors"
        >
          <div className="text-sm text-red-600 space-y-1">
            {dummyDataErrors.map((error, idx) => (
              <p key={idx} className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {error}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
