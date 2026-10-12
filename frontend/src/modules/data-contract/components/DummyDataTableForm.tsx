import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Plus, Upload, X, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Property } from '../interface';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import { ImportSampleDataFromFile } from './ImportSampleDataFromFile';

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
  /** Wired by both views so the import panel can apply rows through the
   * same owner-state pattern as handleDummyDataChange. Requires a schema
   * already on the form -- the button is disabled until one exists. */
  handleImportSampleData?: (rows: Record<string, any>[]) => void;
}

export const DummyDataTableForm = ({
  dummyRows,
  formData,
  dummyDataErrors,
  handleDummyDataChange,
  addDummyRow,
  removeDummyRow,
  handleImportSampleData,
}: DummyDataTableProps) => {
  const { t } = useTranslation();
  const [isImporting, setIsImporting] = useState(false);
  const hasSchema = formData.schema.properties.length > 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink">
          {t('dataContract.addDataContract.sections.sampleData')}
        </p>
        <div className="flex items-center gap-2">
          {handleImportSampleData && (
            <Button
              variant="neutral"
              size="sm"
              icon={Upload}
              onClick={() => setIsImporting(true)}
              disabled={!hasSchema}
              title={
                hasSchema
                  ? undefined
                  : t('dataContract.addDataContract.defineProperties')
              }
              data-testid="dc-sample-import"
            >
              {t('dataContract.addDataContract.buttons.importFromFile')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={Plus}
            onClick={addDummyRow}
            disabled={dummyRows.length >= 10}
            data-testid="dc-sample-add-row"
          >
            {t('dataContract.addDataContract.buttons.addRow')}
          </Button>
        </div>
      </div>

      {isImporting && handleImportSampleData && (
        <ImportSampleDataFromFile
          existingProperties={formData.schema.properties}
          onApply={(rows) => {
            setIsImporting(false);
            handleImportSampleData(rows);
          }}
          onCancel={() => setIsImporting(false)}
        />
      )}

      {formData.schema.properties.length > 0 ? (
        <div
          className="border border-hairline rounded-[8px] overflow-hidden"
          data-testid="dc-sample-table"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {formData.schema.properties.map((prop) => (
                    <th
                      key={prop.name}
                      className="text-left px-4 py-3 text-[12px] font-medium text-muted whitespace-nowrap min-w-[140px]"
                    >
                      {prop.name}{' '}
                      <span className="font-normal text-muted/60">
                        ({prop.logicalType.toUpperCase()})
                      </span>
                    </th>
                  ))}
                  <th className="px-4 py-3 text-[12px] font-medium text-muted text-center w-16">
                    {t('dataContract.addDataContract.labels.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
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
                          <Input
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
                            inputClassName="py-1.5"
                            data-testid={`dc-sample-input-${rowIndex}-${prop.name}`}
                          />
                        </td>
                      ))}
                      <td className="px-4 py-2 text-center">
                        <Button
                          variant="ghost-danger"
                          size="sm"
                          icon={X}
                          aria-label={t('buttons.delete')}
                          onClick={() => removeDummyRow(rowIndex)}
                          data-testid={`dc-sample-del-row-${rowIndex}`}
                        />
                      </td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="border border-dashed border-hairline rounded-[8px] p-6 text-center text-[13px] text-muted">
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
