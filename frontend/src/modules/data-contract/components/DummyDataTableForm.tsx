import { useEffect, useRef, useState } from 'react';
import { Reorder } from 'framer-motion';
import { AlertCircle, Plus, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Property } from '../interface';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { moveRow } from '../utils/importReview';
import { ImportSampleDataFromFile } from './ImportSampleDataFromFile';
import { CARD_CELL, DraggableRow, DragHandle } from './DraggableRow';

const MAX_ROWS = 10;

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
   * already on the form -- the choice is disabled until one exists. */
  handleImportSampleData?: (rows: Record<string, any>[]) => void;
  /** Puts back the rows from before the last import. When given, the message
   * after an import offers Undo. */
  handleUndoSampleImport?: () => void;
  /** Hands over the same rows in a new order. When given, rows can be dragged. */
  onReorderRows?: (rows: Record<string, any>[]) => void;
  /** How many rows the last import brought in; shows the message while set. */
  importedRowCount?: number | null;
  onDismissImportNotice?: () => void;
}

/** Stable ids for the rows, in step with `dummyRows`, so a row keeps its place
 * on screen (and the focus in its inputs) while its values change. */
function useRowIds(length: number) {
  const ids = useRef<string[]>([]);
  const next = useRef(0);
  while (ids.current.length < length) ids.current.push(`row-${next.current++}`);
  if (ids.current.length > length) ids.current = ids.current.slice(0, length);
  return ids;
}

export const DummyDataTableForm = ({
  dummyRows,
  formData,
  dummyDataErrors,
  handleDummyDataChange,
  addDummyRow,
  removeDummyRow,
  handleImportSampleData,
  handleUndoSampleImport,
  onReorderRows,
  importedRowCount,
  onDismissImportNotice,
}: DummyDataTableProps) => {
  const { t } = useTranslation();
  const [isImporting, setIsImporting] = useState(false);
  const hasSchema = formData.schema.properties.length > 0;
  const rowIds = useRowIds(dummyRows.length);
  const atLimit = dummyRows.length >= MAX_ROWS;
  const canReorder = Boolean(onReorderRows) && dummyRows.length > 1;
  const tableRef = useRef<HTMLDivElement>(null);
  // Where the focus should go once the table has caught up (a new row, or the
  // next row down), so typing can carry on from the keyboard.
  const [focusNext, setFocusNext] = useState<{
    row: number;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (!focusNext) return;
    const input = tableRef.current?.querySelector<HTMLInputElement>(
      `[data-testid="dc-sample-input-${focusNext.row}-${focusNext.name}"]`
    );
    if (input) {
      input.focus();
      setFocusNext(null);
    }
  }, [focusNext, dummyRows.length]);

  // Enter moves down the same column, and adds a row after the last one.
  const handleEnter = (rowIndex: number, name: string) => {
    const next = rowIndex + 1;
    if (next < dummyRows.length) {
      setFocusNext({ row: next, name });
    } else if (!atLimit) {
      addDummyRow();
      setFocusNext({ row: next, name });
    }
  };

  const reorderTo = (nextIds: string[]) => {
    if (!onReorderRows) return;
    const rowById = new Map(rowIds.current.map((id, i) => [id, dummyRows[i]]));
    rowIds.current = nextIds;
    onReorderRows(nextIds.map((id) => rowById.get(id) as Record<string, any>));
  };

  const removeRow = (index: number) => {
    rowIds.current = rowIds.current.filter((_, i) => i !== index);
    removeDummyRow(index);
  };

  const addRowAndFocus = () => {
    addDummyRow();
    const first = formData.schema.properties[0]?.name;
    if (first) setFocusNext({ row: dummyRows.length, name: first });
  };

  const choices = [
    {
      id: 'add' as const,
      Icon: Plus,
      label: t('dataContract.addDataContract.choices.addRow'),
      sub: atLimit
        ? t('dataContract.addDataContract.choices.addRowFull', {
            max: MAX_ROWS,
          })
        : t('dataContract.addDataContract.choices.addRowSub', {
            max: MAX_ROWS,
          }),
      active: false,
      disabled: atLimit,
      title: undefined as string | undefined,
      testId: 'dc-sample-add-row',
      onClick: addRowAndFocus,
    },
    ...(handleImportSampleData
      ? [
          {
            id: 'import' as const,
            Icon: Upload,
            label: t('dataContract.addDataContract.choices.importRows'),
            sub: t('dataContract.addDataContract.choices.importRowsSub'),
            active: isImporting,
            disabled: !hasSchema,
            title: hasSchema
              ? undefined
              : t('dataContract.addDataContract.defineProperties'),
            testId: 'dc-sample-import',
            onClick: () => setIsImporting(!isImporting),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <p className="text-[13px] font-medium text-ink">
        {t('dataContract.addDataContract.sections.sampleData')}
      </p>

      {/* Two ways to add rows, as choice cards (same as the schema step). */}
      <div
        className={`grid gap-3 ${
          handleImportSampleData ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {choices.map(
          ({
            id,
            Icon,
            label,
            sub,
            active,
            disabled,
            title,
            testId,
            onClick,
          }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              disabled={disabled}
              title={title}
              aria-pressed={id === 'import' ? active : undefined}
              data-testid={testId}
              className={`flex items-start gap-3 rounded-[10px] border-2 p-4 text-left transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? 'border-primary bg-primary/5'
                  : 'border-hairline bg-white hover:border-primary/40 hover:bg-neutral-50 disabled:hover:border-hairline disabled:hover:bg-white'
              }`}
            >
              <div
                className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[8px] ${
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'bg-gray-100 text-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p
                  className={`text-[13px] font-semibold leading-5 ${
                    active ? 'text-primary' : 'text-ink'
                  }`}
                >
                  {label}
                </p>
                <p className="mt-0.5 text-[11px] leading-4 text-muted">{sub}</p>
              </div>
            </button>
          )
        )}
      </div>

      {importedRowCount != null && (
        <InlineAlert
          variant="success"
          message={
            <span className="flex flex-wrap items-center gap-3">
              <span>
                {t('dataContract.addDataContract.import.sampleDone', {
                  count: importedRowCount,
                })}
              </span>
              {handleUndoSampleImport && (
                <button
                  type="button"
                  onClick={handleUndoSampleImport}
                  className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                  data-testid="dc-sample-undo"
                >
                  {t('dataContract.addDataContract.import.undo')}
                </button>
              )}
            </span>
          }
          onDismiss={onDismissImportNotice}
          data-testid="dc-sample-notice"
        />
      )}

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

      {hasSchema ? (
        <div className="space-y-2">
          <div
            ref={tableRef}
            className="overflow-hidden rounded-[8px] border border-hairline"
            data-testid="dc-sample-table"
          >
            <div className="overflow-x-auto overflow-y-hidden max-md:overflow-visible">
              <table className="w-full text-sm max-md:block">
                <thead className="bg-gray-50 max-md:hidden">
                  <tr>
                    <th className="w-8 px-1 py-3">
                      <span className="sr-only">
                        {t('dataContract.addDataContract.import.order')}
                      </span>
                    </th>
                    {formData.schema.properties.map((prop) => (
                      <th
                        key={prop.name}
                        className="min-w-[140px] whitespace-nowrap px-4 py-3 text-left text-[12px] font-medium text-muted"
                      >
                        {prop.name}{' '}
                        <span className="font-normal text-muted/60">
                          ({prop.logicalType.toUpperCase()})
                        </span>
                      </th>
                    ))}
                    <th className="w-16 px-4 py-3 text-center text-[12px] font-medium text-muted">
                      {t('dataContract.addDataContract.labels.actions')}
                    </th>
                  </tr>
                </thead>
                <Reorder.Group
                  as="tbody"
                  axis="y"
                  values={rowIds.current}
                  onReorder={reorderTo}
                  className="divide-y divide-hairline max-md:block"
                >
                  {rowIds.current.map((id, rowIndex) => {
                    const row = dummyRows[rowIndex] ?? {};
                    return (
                      <DraggableRow
                        key={id}
                        value={id}
                        className="align-top transition-colors hover:bg-gray-50 max-md:block max-md:space-y-2 max-md:p-3"
                        testId={`dc-sample-row-${rowIndex}`}
                      >
                        {(controls) => (
                          <>
                            <td className="w-8 px-1 py-2 max-md:block max-md:px-0 max-md:py-0">
                              <DragHandle
                                controls={controls}
                                enabled={canReorder}
                                label={t(
                                  'dataContract.addDataContract.import.dragHandle'
                                )}
                                onMove={(delta) => {
                                  rowIds.current = moveRow(
                                    rowIds.current,
                                    rowIndex,
                                    delta
                                  );
                                  onReorderRows?.(
                                    moveRow(dummyRows, rowIndex, delta)
                                  );
                                }}
                                testId={`dc-sample-handle-${rowIndex}`}
                                className="mt-1 max-md:mt-0"
                              />
                            </td>
                            {formData.schema.properties.map((prop) => (
                              <td
                                key={prop.name}
                                className={`px-4 py-2 ${CARD_CELL}`}
                                data-label={prop.name}
                              >
                                <Input
                                  type="text"
                                  onKeyDown={(e) => {
                                    if (e.key !== 'Enter') return;
                                    e.preventDefault();
                                    handleEnter(rowIndex, prop.name);
                                  }}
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
                            <td className="px-4 py-2 text-center max-md:block max-md:px-0 max-md:py-0 max-md:text-left">
                              <Button
                                variant="ghost-danger"
                                size="sm"
                                icon={X}
                                aria-label={t('buttons.delete')}
                                onClick={() => removeRow(rowIndex)}
                                data-testid={`dc-sample-del-row-${rowIndex}`}
                              />
                            </td>
                          </>
                        )}
                      </DraggableRow>
                    );
                  })}
                </Reorder.Group>
              </table>
            </div>
          </div>
          <button
            type="button"
            onClick={addRowAndFocus}
            disabled={atLimit}
            className="flex h-[44px] w-full items-center justify-center gap-2 rounded-[8px] border border-dashed border-gray-300 text-[14px] font-medium text-muted transition-colors hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-gray-300 disabled:hover:text-muted"
            data-testid="dc-sample-add-row-inline"
          >
            <Plus className="h-4 w-4" />
            {atLimit
              ? t('dataContract.addDataContract.choices.addRowFull', {
                  max: MAX_ROWS,
                })
              : t('dataContract.addDataContract.import.addRowInline')}
          </button>
          <p
            className="text-[12px] text-muted"
            data-testid="dc-sample-row-count"
          >
            {t('dataContract.addDataContract.import.rowCount', {
              count: dummyRows.length,
              max: MAX_ROWS,
            })}
            {!atLimit &&
              ` · ${t('dataContract.addDataContract.import.enterHint')}`}
          </p>
        </div>
      ) : (
        <div className="rounded-[8px] border border-dashed border-hairline p-6 text-center text-[13px] text-muted">
          {t('dataContract.addDataContract.defineProperties')}
        </div>
      )}

      {dummyDataErrors.length > 0 && (
        <div
          className="rounded-lg border border-red-200 bg-red-50 p-3"
          data-testid="dc-sample-errors"
        >
          <div className="space-y-1 text-sm text-red-600">
            {dummyDataErrors.map((error, idx) => (
              <p key={idx} className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                {error}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
