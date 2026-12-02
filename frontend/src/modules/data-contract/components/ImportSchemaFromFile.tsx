import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Reorder } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Search,
  Table2,
  X,
  ArrowLeft,
  Loader2,
} from 'lucide-react';
import {
  UploadZone,
  type UploadZoneFile,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
import Input from '@/common/components/ui/Input/Input';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Checkbox from '@/common/components/ui/Checkbox';
import { CARD_CELL, DraggableRow, DragHandle } from './DraggableRow';
import SegmentedControl from '@/common/components/ui/SegmentedControl';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  FILE_TOO_LARGE,
  fileTooLargeMessage,
  getUploadErrorMessage,
} from '@/common/utils/uploadError';
import { isValidObjectOrPropertyName } from '@/common/utils/formValidators';
import { useImportSchemaFileMutation } from '../data-contract';
import { LOGICAL_TYPES, AVAILABLE_CONSTRAINTS } from '../utils/constants';
import { translateImportWarning } from '../utils/helpers';
import {
  addConstraintFor,
  applyFilter,
  clearConstraintsFor,
  isModified,
  exampleValues,
  groupWarningsByColumn,
  inclusionState,
  isRenameWarning,
  moveRow,
  needsAttention,
  setTypeFor,
  setIncluded,
  summarizeColumns,
  visibleIndexes,
  type DetectedColumn,
  type ReviewFilter,
} from '../utils/importReview';
import type {
  SchemaImportProposal,
  ImportWarningItem,
  ImportApplyPayload,
  Property,
} from '../interface';
import { getPublicEnv } from '@/common/config/public-env';

const maxFileSize =
  Number(getPublicEnv('NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_BYTES')) || 104857600;

interface ImportSchemaFromFileProps {
  onApply: (payload: ImportApplyPayload) => void;
  onCancel: () => void;
  existingProperties: Property[];
}

/** Format bytes as a human readable string. */
export const formatBytes = (bytes: number): string => {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return unitIndex === 0
    ? `${Math.round(size)} ${units[unitIndex]}`
    : `${size.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
};

/** Map the backend file extension onto a display label. */
const FILE_TYPE_LABELS: Record<string, string> = {
  '.csv': 'CSV',
  '.json': 'JSON',
  '.ndjson': 'NDJSON',
  '.parquet': 'Parquet',
  '.xlsx': 'Excel (.xlsx)',
};

/** Fall back to the raw extension when the type is unknown. */
export const getFileTypeLabel = (ext: string): string =>
  FILE_TYPE_LABELS[ext] ?? ext.replace('.', '').toUpperCase();

// Upload `accept` hint (same real extensions the backend allowlists).
// Schema import reads data files only: CSV, JSON, NDJSON, Parquet, Excel.
const DATA_ACCEPT: Record<string, string[]> = {
  'text/csv': ['.csv'],
  'application/json': ['.json', '.ndjson'],
  'application/octet-stream': ['.parquet'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
    '.xlsx',
  ],
};

function proposalAsRow(p: Property): DetectedColumn {
  return {
    propertyName: p.name,
    logicalType: p.logicalType || '',
    constraints: p.constraints ? [...p.constraints] : [],
    sourceName: p.name,
    included: true,
  };
}

/** De-duplicate a name against a set already taken inside the incoming batch.
 * Exact match: "id" and "ID" are different fields to the real validation
 * engine, so they are never deduped against each other. */
function makeNameUnique(candidate: string, taken: Set<string>): string {
  if (!taken.has(candidate)) {
    taken.add(candidate);
    return candidate;
  }
  let i = 2;
  let next = `${candidate}_${i}`;
  while (taken.has(next)) {
    i += 1;
    next = `${candidate}_${i}`;
  }
  taken.add(next);
  return next;
}

// Notes about a column's type: shown as a small "guessed" label by the type,
// the others (a rename, for example) stay under the name.
const isTypeNote = (code: string) =>
  code === 'type_coerced' || code === 'unsupported_logical_type';

// The list entry that empties a column's type or constraints instead of setting one.
const CLEAR = '__clear__';

export const ImportSchemaFromFile: React.FC<ImportSchemaFromFileProps> = ({
  onApply,
  onCancel,
  existingProperties,
}) => {
  const { t, i18n } = useTranslation();
  const [importSchemaFile, { isLoading: isImporting }] =
    useImportSchemaFileMutation();

  // --- wizard state --- no mode picker: schema import is always a data file.
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // --- file state ---
  const [fileMetadata, setFileMetadata] = useState<{
    name: string;
    type: string;
    size: number;
  } | null>(null);
  const [importErrors, setImportErrors] = useState<string | null>(null);

  // --- review state ---
  const [proposal, setProposal] = useState<SchemaImportProposal | null>(null);
  const [rows, setRows] = useState<DetectedColumn[]>([]);
  const [applyMode, setApplyMode] = useState<'replace' | 'append'>('append');
  const [confirmingReplace, setConfirmingReplace] = useState(false);
  const [query, setQuery] = useState('');
  const [suffix, setSuffix] = useState('_new');
  // Into a contract that already has columns, the first thing shown is one
  // short summary with one main action. The full table is one click away.
  const [quick, setQuick] = useState(false);
  // After the person has opened the full review twice, it opens straight away.
  const REVIEW_KEY = 'dc-import-review-opened';
  const reviewOpened = () => {
    try {
      return Number(window.localStorage.getItem(REVIEW_KEY)) || 0;
    } catch {
      return 0;
    }
  };
  const rememberReview = () => {
    try {
      window.localStorage.setItem(REVIEW_KEY, String(reviewOpened() + 1));
    } catch {
      /* the short screen simply keeps showing */
    }
  };
  const [filter, setFilter] = useState<ReviewFilter>('all');
  // What the file proposed, so "Reset" can put it all back.
  const [initialRows, setInitialRows] = useState<DetectedColumn[]>([]);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const uploadZoneRef = useRef<UploadZoneHandle>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const uploadFiles: UploadZoneFile[] = file ? [{ file }] : [];

  // Scroll the panel into view when it opens / advances, so long property
  // lists don't make it look like nothing happened.
  useEffect(() => {
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [step]);

  const clearUpload = useCallback(() => {
    setFile(null);
    setUploadError(null);
    setImportErrors(null);
    setProposal(null);
    setRows([]);
    setApplyMode('append');
    setQuery('');
    setFilter('all');
    setQuick(false);
    setInitialRows([]);
    uploadZoneRef.current?.clear();
  }, []);

  const handleCancel = () => {
    clearUpload();
    onCancel();
  };

  const handleFile = (files: File[]) => {
    const chosen = files[0] ?? null;
    if (!chosen) return;
    setFile(chosen);
    setUploadError(null);
    // Check file size before uploading
    if (chosen && chosen.size > maxFileSize) {
      setUploadError(
        fileTooLargeMessage(t, chosen.size, maxFileSize, i18n.language)
      );
      return;
    }
    setStep('upload');
    // No separate "upload" click: the file is read as soon as it is chosen.
    void runUpload(chosen);
  };

  const handleDropRejected = () => {
    setFile(null);
    setUploadError(t('dataContract.addDataContract.import.errors.invalidFile'));
  };

  // --- upload + preview ---
  const runUpload = async (chosen: File) => {
    setUploadError(null);
    setImportErrors(null);
    const formData = new FormData();
    formData.append('uploadedFile', chosen);
    try {
      const result = await importSchemaFile(formData).unwrap();
      setFileMetadata({
        name: result.file_name,
        type:
          result.file_type ||
          t('dataContract.addDataContract.import.typeUnknown'),
        size: result.file_size_bytes,
      });
      setImportErrors(null);
      setProposal(result);
      const columns =
        result.properties && result.properties.length > 0
          ? result.properties.map(proposalAsRow)
          : [];
      const start = leaveOutClashing(columns);
      setRows(start);
      setInitialRows(start);
      setQuick(
        reviewOpened() < 2 &&
          start.some((r, i) => columns[i].included && !r.included)
      );
      // A long list of left out columns stays out of the way: show what
      // will be added first.
      const keptCount = start.filter((r) => r.included).length;
      setFilter(
        columns.length - keptCount >= 10 && keptCount > 0 ? 'added' : 'all'
      );
      setApplyMode('append');
      setStep('review');
    } catch (err) {
      setFileMetadata(null);
      // A 413 (Django or nginx) must go through getUploadErrorMessage so the
      // user sees their locale's fileTooLarge text, not the backend's English
      // errorMessage. Other errors keep the backend's descriptive, path-redacted
      // errorMessage (e.g. "Failed to parse the CSV data file: <reason>").
      const isUploadTooLarge =
        (err as any)?.status === 413 ||
        (err as any)?.originalStatus === 413 ||
        (err as any)?.data?.code === FILE_TOO_LARGE;
      const errorMessage =
        !isUploadTooLarge &&
        typeof err === 'object' &&
        err !== null &&
        'data' in err &&
        typeof err.data === 'object' &&
        err.data !== null &&
        'errorMessage' in err.data &&
        typeof err.data.errorMessage === 'string'
          ? err.data.errorMessage
          : undefined;
      setImportErrors(
        errorMessage
          ? errorMessage
          : getUploadErrorMessage(
              err,
              t,
              'dataContract.addDataContract.import.errors.uploadFailed'
            )
      );
    }
  };

  // --- review edits ---
  const updateRow = (index: number, patch: Partial<DetectedColumn>) => {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r))
    );
  };

  const setRowName = (index: number, name: string) => {
    updateRow(index, { propertyName: name });
  };

  const toggleConstraint = (index: number, constraint: string) => {
    updateRow(index, {
      constraints: rows[index].constraints.includes(constraint)
        ? rows[index].constraints.filter((c) => c !== constraint)
        : [...rows[index].constraints, constraint],
    });
  };

  const applyReplaceMode = () => {
    setApplyMode('replace');
    // Replace drops the existing columns, so the file's own copy of a column
    // that was only left out because it already existed comes back in.
    setRows((prev) =>
      prev.map((r) =>
        !r.included && existingNames.has(r.propertyName.trim())
          ? { ...r, included: true }
          : r
      )
    );
  };

  const setApplyModeWith = (next: 'replace' | 'append') => {
    if (next === 'replace' && existingProperties.length > 0) {
      setConfirmingReplace(true);
      return;
    }
    setApplyMode(next);
    // Back to adding: columns that share a name with one already in the
    // contract are left out again, instead of blocking the import.
    if (next === 'append') setRows((prev) => leaveOutClashing(prev));
  };

  // A free name for a column whose own name is already taken: the name plus
  // the chosen ending, then a number if that is taken too.
  const freeNameFor = (name: string, taken: Set<string>) => {
    const base = `${name}${suffix || '_new'}`;
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}_${n}`)) n += 1;
    return `${base}_${n}`;
  };

  const toggleIncluded = (index: number) => {
    const row = rows[index];
    if (!row.included && applyMode === 'append') {
      const name = row.propertyName.trim();
      if (existingNames.has(name)) {
        // Adding a column that already exists: it goes in under a new name.
        const taken = new Set([
          ...existingNames,
          ...rows.map((r) => r.propertyName.trim()),
        ]);
        updateRow(index, {
          included: true,
          propertyName: freeNameFor(name, taken),
        });
        return;
      }
    }
    updateRow(index, { included: !row.included });
  };

  const addClashingWithNewNames = () => {
    const taken = new Set([
      ...existingNames,
      ...rows.map((r) => r.propertyName.trim()),
    ]);
    setRows((prev) =>
      prev.map((r) => {
        const name = r.propertyName.trim();
        if (r.included || !existingNames.has(name)) return r;
        const next = freeNameFor(name, taken);
        taken.add(next);
        return { ...r, included: true, propertyName: next };
      })
    );
  };

  // --- derived review data ---
  // Exact match throughout: "id" and "ID" are different fields to the real
  // validation engine, so an imported column never collides with an existing
  // property of a different case -- it is simply a new, distinct property.
  const existingNames = useMemo(
    () => new Set((existingProperties || []).map((p) => p.name)),
    [existingProperties]
  );

  const existingTypes = useMemo(
    () =>
      new Map((existingProperties || []).map((p) => [p.name, p.logicalType])),
    [existingProperties]
  );

  const leaveOutClashing = (cols: DetectedColumn[]) =>
    cols.map((c) =>
      existingNames.has(c.propertyName.trim()) ? { ...c, included: false } : c
    );

  const collisionNames = useMemo(
    () =>
      new Set(
        rows
          .filter(
            (r) => applyMode === 'append' && r.included && r.propertyName.trim()
          )
          .map((r) => r.propertyName.trim())
          .filter((n) => existingNames.has(n))
      ),
    [rows, existingNames, applyMode]
  );

  // warnings for the review: the ones about one column sit on that row, the
  // rest stay in the block above the table. Nothing is hidden.
  const warnings = useMemo(
    () => (proposal?.warnings?.length ? proposal.warnings : []),
    [proposal]
  );
  const { byRow: rowWarnings, general: generalWarnings } = useMemo(
    () => groupWarningsByColumn(rows, warnings),
    [rows, warnings]
  );
  const summary = useMemo(
    () => summarizeColumns(rows, warnings),
    [rows, warnings]
  );
  const attention = useMemo(() => {
    const set = new Set<number>();
    rows.forEach((row, index) => {
      const name = row.propertyName.trim();
      if (
        needsAttention(row, {
          hasWarning: (rowWarnings[index] ?? []).length > 0,
          clashes: collisionNames.has(name),
          nameValid: !name || isValidObjectOrPropertyName(name, t).isValid,
        })
      )
        set.add(index);
    });
    return set;
  }, [rows, rowWarnings, collisionNames, t]);
  const shownIndexes = useMemo(
    () => applyFilter(rows, visibleIndexes(rows, query), filter, attention),
    [rows, query, filter, attention]
  );
  // How many columns a change for all of them would reach.
  const bulkCount = shownIndexes.filter((i) => rows[i].included).length;
  // The first few rows of the file, for checking types against real values.
  const previewRows = (proposal?.sample_rows ?? []).slice(0, 5);
  // Reordering only makes sense on the full list, in its real order.
  const canReorder = filter === 'all' && !query.trim();
  const shownState = inclusionState(rows, shownIndexes);
  const differentTypeCount = rows.filter((r) => {
    const existing = existingTypes.get(r.propertyName.trim());
    return (
      !r.included && existing && r.logicalType && existing !== r.logicalType
    );
  }).length;
  const newNames = rows.filter((r) => r.included).map((r) => r.propertyName);
  const leftOutClashing = rows.filter(
    (r) =>
      applyMode === 'append' &&
      !r.included &&
      existingNames.has(r.propertyName.trim())
  ).length;

  const collisionsUnresolved = collisionNames.size > 0;
  const rowsResolved = rows;

  // Apply stays disabled until every included row is valid AND every
  // collision in append mode has an explicit skip/rename choice.
  const readyToApply = Boolean(
    rowsResolved.some((r) => r.included) &&
      rowsResolved.every(
        (r) =>
          !r.included ||
          (r.propertyName.trim() &&
            isValidObjectOrPropertyName(r.propertyName.trim(), t).isValid &&
            r.logicalType)
      ) &&
      !collisionsUnresolved
  );

  // Included columns that still lack a valid name or a type.
  const incompleteCount = rowsResolved.filter(
    (r) =>
      r.included &&
      (!r.propertyName.trim() ||
        !isValidObjectOrPropertyName(r.propertyName.trim(), t).isValid ||
        !r.logicalType)
  ).length;
  const blockedKey: string | null = readyToApply
    ? null
    : !rows.some((r) => r.included)
      ? 'blockedNone'
      : incompleteCount > 0
        ? 'blockedIncomplete'
        : collisionsUnresolved
          ? 'blockedClashes'
          : null;
  const modified = isModified(initialRows, rows);

  const resetChanges = () => {
    setRows(initialRows);
    // back to what the file proposed, which is adding to the existing columns
    setApplyMode('append');
    setQuery('');
    setFilter('all');
    setConfirmingReset(false);
  };

  const handleApplyImpl = () => {
    if (!readyToApply) return;

    // rows, not rowsResolved: the lookup below is keyed by the original
    // colliding name, not the already-renamed one.
    const included = rows.filter((r) => r.included);

    if (applyMode === 'replace') {
      // Replace disregards existing columns: just keep each chosen row once.
      const taken = new Set<string>();
      const props = included.map((r) => ({
        name: makeNameUnique(r.propertyName.trim(), taken),
        logicalType: r.logicalType,
        constraints: r.constraints,
      }));
      onApply({
        properties: props,
        replaceAll: true,
        schemaName: proposal?.schema_name,
        physicalType: proposal?.physical_type,
      });
      handleCancel();
      return;
    }

    // Append: a column that shares a name with an existing one can only get
    // here under a new name (Add stays disabled until then); a repeated name
    // is still suffixed so the form never receives one.
    const taken = new Set(existingNames);
    const props = included.map((r) => ({
      name: makeNameUnique(r.propertyName.trim(), taken),
      logicalType: r.logicalType,
      constraints: r.constraints,
    }));

    onApply({
      properties: props,
      replaceAll: false,
      skippedCount: leftOutClashing,
      schemaName: proposal?.schema_name,
      physicalType: proposal?.physical_type,
    });
    handleCancel();
  };

  const getWarningText = (w: ImportWarningItem) => translateImportWarning(w, t);

  const constraintLabel = (value: string) =>
    t(
      `dataContract.addDataContract.constraints.${value
        .toLowerCase()
        .replace(/\s+/g, '')}`
    );

  return (
    <>
      <div
        className="mt-4 pt-5 border-t border-hairline space-y-5"
        ref={panelRef}
      >
        {/* Upload file */}
        {step === 'upload' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Table2 className="w-4 h-4 text-primary" />
              <p className="text-[13px] font-medium text-ink">
                {t('dataContract.addDataContract.import.uploadTitle')}
              </p>
            </div>
            <UploadZone
              ref={uploadZoneRef}
              accept={DATA_ACCEPT}
              maxFiles={1}
              files={uploadFiles}
              onDropAccepted={handleFile}
              onDropRejected={handleDropRejected}
              onRemoveFile={() => clearUpload()}
              idleLabel={t('dataContract.addDataContract.import.dataIdle')}
              dragActiveLabel={t(
                'dataContract.addDataContract.import.dataDragActive'
              )}
              helperText={t('dataContract.addDataContract.import.dataHelper')}
              actionLabel={t('dataContract.addDataContract.import.chooseFile')}
              error={uploadError}
            />
            {importErrors && (
              <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-[8px] text-[12px] text-red-800">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">
                    {t('dataContract.addDataContract.import.fileSummaryTitle')}
                  </p>
                  <p className="text-red-700">{importErrors}</p>
                </div>
              </div>
            )}
            {!importErrors && file && fileMetadata && (
              <div className="flex items-start gap-2 p-3 bg-primary/5 border border-primary/20 rounded-[8px] text-[12px] text-ink/85">
                <Table2 className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium text-primary">
                    {t('dataContract.addDataContract.import.fileSummaryTitle')}
                  </p>
                  <p className="text-ink/75">{fileMetadata.name}</p>
                  <p className="text-ink/60">
                    {t('dataContract.addDataContract.import.fileType')}:{' '}
                    {getFileTypeLabel(fileMetadata.type)}
                  </p>
                  <p className="text-ink/60">
                    {t('dataContract.addDataContract.import.fileSize')}:{' '}
                    {formatBytes(fileMetadata.size)}
                  </p>
                  <p className="text-ink/60">
                    {t('dataContract.addDataContract.import.columnsDetected')}:{' '}
                    {proposal?.columns ?? 0}
                  </p>
                  <p className="text-ink/60">
                    {t('dataContract.addDataContract.import.rowsSeen')}:{' '}
                    {proposal?.rows ?? 0}
                  </p>
                  <p className="text-ink/60">
                    {t(
                      'dataContract.addDataContract.import.maxSupportedExact',
                      {
                        label: proposal?.max_supported_size_label ?? '—',
                      }
                    )}
                  </p>
                  <p className="text-ink/60">
                    {t(
                      'dataContract.addDataContract.import.maxSupportedCellsExact',
                      {
                        label: proposal?.max_supported_cells_label ?? '—',
                      }
                    )}
                  </p>
                </div>
              </div>
            )}
            {!isImporting && (
              <>
                <div
                  className="flex flex-wrap items-center justify-center gap-2"
                  data-testid="dc-import-formats"
                >
                  {['CSV', 'JSON', 'NDJSON', 'Parquet', 'XLSX'].map(
                    (format) => (
                      <span
                        key={format}
                        className="rounded-full border border-gray-200 bg-white px-3 py-1 text-[12px] font-medium text-muted"
                      >
                        {format}
                      </span>
                    )
                  )}
                </div>
                <p
                  className="text-center text-[12px] text-muted"
                  data-testid="dc-import-limits"
                >
                  {t('dataContract.addDataContract.import.limits')}
                </p>
              </>
            )}
            {isImporting && (
              <div className="space-y-3" data-testid="dc-import-reading-hint">
                <p className="flex items-center gap-2 text-[13px] text-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('dataContract.addDataContract.import.readingHint')}
                  {file && (
                    <span className="truncate font-medium text-ink">
                      {file.name}
                    </span>
                  )}
                </p>
                <div className="animate-pulse space-y-2" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-9 rounded-[8px] bg-gray-100" />
                  ))}
                </div>
              </div>
            )}
            {(uploadError || importErrors) && file && !isImporting && (
              <button
                type="button"
                onClick={() => clearUpload()}
                className="h-[44px] px-4 border border-gray-200 hover:border-primary hover:text-primary rounded-[8px] text-[14px] font-medium text-ink transition-colors"
                data-testid="dc-import-try-another"
              >
                {t('dataContract.addDataContract.import.tryAnother')}
              </button>
            )}
            <div
              className="flex items-center justify-end gap-3 pt-1"
              data-testid="dc-import-actions"
            >
              <button
                type="button"
                onClick={handleCancel}
                className="flex items-center justify-center gap-2 h-[44px] min-w-[120px] px-5 border border-hairline hover:bg-gray-50 text-muted rounded-[8px] text-[14px] font-medium transition-colors"
                data-testid="dc-import-cancel"
              >
                <X className="w-4 h-4" />
                {t('buttons.cancel')}
              </button>
            </div>
          </div>
        )}
        {/* Review, short version: one summary and one main action */}
        {step === 'review' && quick && (
          <div
            className="space-y-5 py-2 text-center"
            data-testid="dc-import-quick"
          >
            <div>
              {proposal?.schema_name && (
                <p className="truncate text-[13px] text-muted">
                  {proposal.schema_name}
                </p>
              )}
              <p className="mt-1 text-[16px] font-medium text-ink">
                {summary.included > 0
                  ? t('dataContract.addDataContract.import.quickTitle', {
                      count: summary.included,
                    })
                  : t('dataContract.addDataContract.import.quickNothingNew')}
              </p>
              {newNames.length > 0 && (
                <p
                  className="mx-auto mt-1 max-w-[520px] truncate text-[13px] text-ink/80"
                  data-testid="dc-import-quick-names"
                >
                  {newNames.slice(0, 4).join(', ')}
                  {newNames.length > 4 && ` +${newNames.length - 4}`}
                </p>
              )}
              <p className="mt-1 text-[13px] text-muted">
                {t('dataContract.addDataContract.import.quickHelp', {
                  count: leftOutClashing,
                })}
              </p>
              {differentTypeCount > 0 && (
                <p
                  className="mt-1 text-[12px] text-amber-700"
                  data-testid="dc-import-quick-types"
                >
                  {t(
                    'dataContract.addDataContract.import.quickDifferentTypes',
                    {
                      count: differentTypeCount,
                    }
                  )}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {summary.included > 0 && readyToApply ? (
                <button
                  type="button"
                  onClick={handleApplyImpl}
                  className="flex h-[44px] items-center justify-center gap-2 rounded-[8px] bg-primary px-5 text-[14px] font-medium text-white transition-colors hover:bg-primary-hover"
                  data-testid="dc-import-quick-apply"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {t('dataContract.addDataContract.import.applyAppendCount', {
                    count: summary.included,
                  })}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    clearUpload();
                    setStep('upload');
                  }}
                  className="h-[44px] rounded-[8px] bg-primary px-5 text-[14px] font-medium text-white transition-colors hover:bg-primary-hover"
                  data-testid="dc-import-quick-other"
                >
                  {t('dataContract.addDataContract.import.tryAnother')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  rememberReview();
                  setQuick(false);
                }}
                className="h-[44px] rounded-[8px] border border-gray-200 bg-white px-4 text-[14px] font-medium text-ink transition-colors hover:border-primary hover:text-primary"
                data-testid="dc-import-quick-review"
              >
                {t('dataContract.addDataContract.import.quickReview')}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[12px]">
              <button
                type="button"
                onClick={() => {
                  addClashingWithNewNames();
                  setQuick(false);
                }}
                className="text-muted underline underline-offset-2 hover:text-ink"
                data-testid="dc-import-quick-add-clashing"
              >
                {t('dataContract.addDataContract.import.clashAddAll')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuick(false);
                  setApplyModeWith('replace');
                }}
                className="text-muted underline underline-offset-2 hover:text-ink"
                data-testid="dc-import-quick-replace"
              >
                {t('dataContract.addDataContract.import.quickReplace', {
                  existing: existingProperties.length,
                })}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="text-muted underline underline-offset-2 hover:text-ink"
                data-testid="dc-import-quick-cancel"
              >
                {t('buttons.cancel')}
              </button>
            </div>
          </div>
        )}
        {/* Review */}
        {step === 'review' && !quick && (
          <div className="space-y-4">
            {/* What was found, and the action, together at the top */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0" data-testid="dc-import-summary">
                {proposal?.schema_name && (
                  <p className="truncate text-[15px] font-medium text-ink leading-tight">
                    {proposal.schema_name}
                  </p>
                )}
                <p className="text-[13px] text-muted">
                  {t('dataContract.addDataContract.import.summaryMain', {
                    included: summary.included,
                    found: summary.found,
                  })}
                  {summary.renamed > 0 &&
                    ` · ${t(
                      'dataContract.addDataContract.import.summaryRenamed',
                      { count: summary.renamed }
                    )}`}
                  {summary.skipped > 0 &&
                    ` · ${t(
                      'dataContract.addDataContract.import.summarySkipped',
                      { count: summary.skipped }
                    )}`}
                </p>
              </div>
            </div>

            {/* Add or replace: only when there is something to replace */}
            {existingProperties.length > 0 && (
              <div className="sticky -top-5 z-20 -mx-6 space-y-1 border-b border-transparent bg-white px-6 pb-2 pt-4 -mt-4">
                <div className="inline-flex overflow-hidden rounded-[8px] border border-hairline bg-white p-0.5">
                  {(['append', 'replace'] as const).map((am) => {
                    const selected = applyMode === am;
                    return (
                      <button
                        key={am}
                        type="button"
                        onClick={() => setApplyModeWith(am)}
                        aria-pressed={selected}
                        className={`h-[36px] rounded-[6px] px-4 text-[13px] font-medium transition-colors ${
                          selected
                            ? 'bg-primary text-white'
                            : 'text-muted hover:bg-gray-50 hover:text-ink'
                        }`}
                        data-testid={`dc-import-apply-${am}`}
                      >
                        {t(
                          `dataContract.addDataContract.import.applyModes.${am}`,
                          { existing: existingProperties.length }
                        )}
                      </button>
                    );
                  })}
                </div>
                <p
                  className="text-[12px] text-muted"
                  data-testid="dc-import-apply-help"
                >
                  {applyMode === 'replace'
                    ? t(
                        'dataContract.addDataContract.import.applyHelpReplace',
                        {
                          count: summary.included,
                          existing: existingProperties.length,
                        }
                      )
                    : t('dataContract.addDataContract.import.applyHelpAppend', {
                        count: summary.included,
                        existing: existingProperties.length,
                      })}
                </p>
              </div>
            )}

            {/* Notes about the file as a whole, closed until someone wants them */}
            {generalWarnings.length > 0 && (
              <details
                className="text-[12px] text-amber-800"
                data-testid="dc-import-warnings"
              >
                <summary className="cursor-pointer">
                  {t('dataContract.addDataContract.import.warningsTitle', {
                    count: generalWarnings.length,
                  })}
                </summary>
                <div className="mt-1 space-y-1 max-h-32 overflow-y-auto">
                  {generalWarnings.map((w, i) => (
                    <p key={`${w.code}-${i}`}>{getWarningText(w)}</p>
                  ))}
                </div>
              </details>
            )}

            {/* Detected-columns summary */}
            {proposal?.schema_name && (
              <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-[8px] text-[12px] text-ink/75">
                <Table2 className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate">
                  {t('dataContract.addDataContract.import.dataProposal', {
                    name: proposal.schema_name,
                    columns: rows.length,
                  })}
                  {fileMetadata && proposal && (
                    <span className="text-ink/60 ml-2">
                      — {fileMetadata.name} ·{' '}
                      {getFileTypeLabel(fileMetadata.type)} ·{' '}
                      {formatBytes(fileMetadata.size)}
                    </span>
                  )}
                </span>
              </div>
            )}

            {applyMode === 'append' && leftOutClashing > 0 && (
              <InlineAlert
                variant="info"
                data-testid="dc-import-clash-banner"
                message={
                  <span className="flex flex-wrap items-center gap-3">
                    <span>
                      {t('dataContract.addDataContract.import.summarySkipped', {
                        count: leftOutClashing,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={addClashingWithNewNames}
                      className="font-medium text-primary underline underline-offset-2 hover:text-primary-hover"
                      data-testid="dc-import-clash-add-all"
                    >
                      {t('dataContract.addDataContract.import.clashAddAll')}
                    </button>
                    {leftOutClashing >= 5 && (
                      <label className="flex items-center gap-2 text-[12px] text-muted">
                        {t('dataContract.addDataContract.import.clashSuffix')}
                        <input
                          type="text"
                          value={suffix}
                          onChange={(e) =>
                            setSuffix(
                              e.target.value.replace(/[^A-Za-z0-9_]/g, '')
                            )
                          }
                          className="h-[30px] w-24 rounded-[6px] border border-hairline bg-white px-2 text-[12px] text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                          data-testid="dc-import-clash-suffix"
                        />
                      </label>
                    )}
                  </span>
                }
              />
            )}

            {previewRows.length > 0 && (
              <details className="text-[13px]" data-testid="dc-import-preview">
                <summary className="cursor-pointer text-muted hover:text-ink">
                  {t('dataContract.addDataContract.import.previewTitle', {
                    count: previewRows.length,
                  })}
                </summary>
                <div className="mt-2 overflow-x-auto rounded-[8px] border border-hairline">
                  <table className="w-full text-[12px]">
                    <thead className="bg-gray-50 text-muted">
                      <tr>
                        {rows
                          .filter((r) => r.included)
                          .map((r) => (
                            <th
                              key={r.sourceName}
                              className="px-3 py-2 text-left font-medium whitespace-nowrap"
                            >
                              {r.propertyName || r.sourceName}
                            </th>
                          ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {previewRows.map((sample, i) => (
                        <tr key={i}>
                          {rows
                            .filter((r) => r.included)
                            .map((r) => (
                              <td
                                key={r.sourceName}
                                className="max-w-[180px] truncate px-3 py-1.5 text-ink"
                              >
                                {String(sample?.[r.sourceName] ?? '')}
                              </td>
                            ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}

            {/* One row: find columns, and choose which to look at */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t(
                      'dataContract.addDataContract.import.searchPlaceholder'
                    )}
                    aria-label={t(
                      'dataContract.addDataContract.import.searchPlaceholder'
                    )}
                    className="h-[44px] w-full pl-10 pr-3 bg-white border border-gray-200 rounded-[8px] text-[14px] text-ink placeholder-gray-400 outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                    data-testid="dc-import-search"
                  />
                </div>
                <div data-testid="dc-import-filter">
                  <SegmentedControl
                    size="lg"
                    aria-label={t(
                      'dataContract.addDataContract.import.filterGroup'
                    )}
                    value={filter}
                    onChange={setFilter}
                    options={[
                      {
                        value: 'all' as const,
                        label: `${t('dataContract.addDataContract.import.filterAll')} ${rows.length}`,
                      },
                      {
                        value: 'added' as const,
                        label: `${t('dataContract.addDataContract.import.filterAdded')} ${summary.included}`,
                      },
                      {
                        value: 'attention' as const,
                        label: `${t('dataContract.addDataContract.import.filterAttention')} ${attention.size}`,
                      },
                      {
                        value: 'left-out' as const,
                        label: `${t('dataContract.addDataContract.import.filterLeftOut')} ${summary.skipped}`,
                      },
                    ]}
                  />
                </div>
              </div>
              {query.trim() && (
                <p
                  className="text-[13px] text-muted"
                  data-testid="dc-import-showing"
                >
                  {t('dataContract.addDataContract.import.showing', {
                    shown: shownIndexes.length,
                    total: rows.length,
                  })}
                </p>
              )}
            </div>

            {warnings.some((w) => w.code === 'headers_only') && (
              <InlineAlert
                variant="info"
                message={t('dataContract.addDataContract.import.headersOnly')}
                data-testid="dc-import-headers-only"
              />
            )}

            {/* On small screens the table header is hidden, so select all lives here */}
            <label className="flex items-center gap-2 text-[14px] text-ink md:hidden">
              <Checkbox
                checked={shownState === 'all'}
                indeterminate={shownState === 'some'}
                disabled={shownIndexes.length === 0}
                onChange={() =>
                  setRows((prev) =>
                    setIncluded(prev, shownIndexes, shownState !== 'all')
                  )
                }
                data-testid="dc-import-select-all-phone"
              />
              {t('dataContract.addDataContract.import.selectAllShown')}
            </label>

            {/* The columns */}
            <div className="border border-hairline rounded-[8px]">
              <table className="w-full text-sm max-md:block">
                <thead className="bg-gray-50 rounded-t-[8px] max-md:hidden">
                  <tr>
                    <th className="w-8 px-1 py-2">
                      <span className="sr-only">
                        {t('dataContract.addDataContract.import.order')}
                      </span>
                    </th>
                    <th className="w-10 px-3 py-2 text-center">
                      <Checkbox
                        checked={shownState === 'all'}
                        indeterminate={shownState === 'some'}
                        disabled={shownIndexes.length === 0}
                        onChange={() =>
                          setRows((prev) =>
                            setIncluded(
                              prev,
                              shownIndexes,
                              shownState !== 'all'
                            )
                          )
                        }
                        aria-label={t(
                          'dataContract.addDataContract.import.selectAllShown'
                        )}
                        data-testid="dc-import-select-all"
                      />
                    </th>
                    <th className="text-left px-3 py-2 text-[12px] font-medium text-muted">
                      {t('dataContract.addDataContract.labels.propertyName')}
                    </th>
                    <th className="text-left px-3 py-2 text-[12px] font-medium text-muted">
                      <div className="flex flex-col items-start gap-1">
                        <span>
                          {t('dataContract.addDataContract.labels.logicalType')}
                        </span>
                        {rows.length > 1 && (
                          <Dropdown
                            portal
                            size="sm"
                            value={null}
                            onChange={(value) =>
                              setRows((prev) =>
                                setTypeFor(
                                  prev,
                                  shownIndexes,
                                  value === CLEAR ? '' : value
                                )
                              )
                            }
                            options={[
                              ...LOGICAL_TYPES.map((lt) => ({
                                value: lt.value,
                                label: lt.label,
                              })),
                              {
                                value: CLEAR,
                                label: t(
                                  'dataContract.addDataContract.import.clearAllTypes'
                                ),
                              },
                            ]}
                            placeholder={t(
                              'dataContract.addDataContract.import.setAll'
                            )}
                            ariaLabel={t(
                              'dataContract.addDataContract.import.setAllAria',
                              { count: bulkCount }
                            )}
                            className="w-[120px] font-normal"
                            data-testid="dc-import-bulk-type"
                          />
                        )}
                      </div>
                    </th>
                    <th className="text-left px-3 py-2 text-[12px] font-medium text-muted">
                      <div className="flex flex-col items-start gap-1">
                        <span>
                          {t('dataContract.addDataContract.labels.constraints')}
                        </span>
                        {rows.length > 1 && (
                          <Dropdown
                            portal
                            size="sm"
                            value={null}
                            onChange={(value) =>
                              setRows((prev) =>
                                value === CLEAR
                                  ? clearConstraintsFor(prev, shownIndexes)
                                  : addConstraintFor(prev, shownIndexes, value)
                              )
                            }
                            options={[
                              ...AVAILABLE_CONSTRAINTS.map((c) => ({
                                value: c.value,
                                label: constraintLabel(c.value),
                              })),
                              {
                                value: CLEAR,
                                label: t(
                                  'dataContract.addDataContract.import.clearAllConstraints'
                                ),
                              },
                            ]}
                            placeholder={t(
                              'dataContract.addDataContract.import.addToAll'
                            )}
                            ariaLabel={t(
                              'dataContract.addDataContract.import.addToAllAria',
                              { count: bulkCount }
                            )}
                            className="w-[130px] font-normal"
                            data-testid="dc-import-bulk-constraint"
                          />
                        )}
                      </div>
                    </th>
                    <th className="text-left px-3 py-2 text-[12px] font-medium text-muted whitespace-nowrap align-top">
                      {t('dataContract.addDataContract.labels.exampleValues')}
                    </th>
                  </tr>
                </thead>
                <Reorder.Group
                  as="tbody"
                  axis="y"
                  values={rows}
                  onReorder={setRows}
                  className={`divide-y divide-hairline max-md:block ${
                    rows.length > 30 ? '[&_td]:py-1' : ''
                  }`}
                >
                  {shownIndexes.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-3 py-6 text-center text-[12px] text-muted"
                        data-testid="dc-import-no-match"
                      >
                        {rows.length === 0
                          ? t('dataContract.addDataContract.import.noColumns')
                          : t('dataContract.addDataContract.import.noMatch')}
                      </td>
                    </tr>
                  )}
                  {shownIndexes.map((index) => {
                    const row = rows[index];
                    const nameCheck = isValidObjectOrPropertyName(
                      row.propertyName.trim(),
                      t
                    );
                    const invalid =
                      row.included &&
                      (!row.propertyName.trim() ||
                        !nameCheck.isValid ||
                        !row.logicalType);
                    const collides =
                      row.included &&
                      collisionNames.has(row.propertyName.trim());
                    const examples = exampleValues(
                      proposal?.sample_rows,
                      row.sourceName
                    );
                    return (
                      <DraggableRow
                        key={row.sourceName}
                        value={row}
                        className={`align-top max-md:block max-md:p-3 max-md:space-y-2 ${row.included ? '' : 'opacity-50'} ${
                          invalid
                            ? 'bg-red-50/50'
                            : collides
                              ? 'bg-amber-50/40'
                              : ''
                        }`}
                        testId={`dc-import-row-${index}`}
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
                                disabledHint={t(
                                  'dataContract.addDataContract.import.reorderHint'
                                )}
                                onMove={(delta) =>
                                  setRows((prev) => moveRow(prev, index, delta))
                                }
                                testId={`dc-import-row-${index}-handle`}
                                className="mt-2 max-md:mt-0"
                              />
                            </td>
                            <td className="px-3 py-2 text-center max-md:block max-md:px-0 max-md:py-0 max-md:text-left">
                              <Checkbox
                                wrapperClassName="mt-2.5"
                                checked={row.included}
                                onChange={() => toggleIncluded(index)}
                                aria-label={t(
                                  'dataContract.addDataContract.labels.include'
                                )}
                                data-testid={`dc-import-row-${index}-include`}
                              />
                            </td>
                            <td
                              className={`px-3 py-2 ${CARD_CELL}`}
                              data-label={t(
                                'dataContract.addDataContract.labels.propertyName'
                              )}
                            >
                              <Input
                                type="text"
                                onKeyDown={(e) => {
                                  // Enter moves on to the next column's name
                                  if (e.key !== 'Enter') return;
                                  e.preventDefault();
                                  const next =
                                    shownIndexes[
                                      shownIndexes.indexOf(index) + 1
                                    ];
                                  if (next === undefined) return;
                                  panelRef.current
                                    ?.querySelector<HTMLInputElement>(
                                      `[data-testid="dc-import-row-${next}-name"]`
                                    )
                                    ?.focus();
                                }}
                                value={row.propertyName}
                                onChange={(e) =>
                                  setRowName(index, e.target.value)
                                }
                                className="w-full min-w-[140px]"
                                data-testid={`dc-import-row-${index}-name`}
                                error={
                                  row.included &&
                                  row.propertyName.trim() &&
                                  !nameCheck.isValid
                                    ? nameCheck.errorMessage
                                    : undefined
                                }
                              />
                              {collides && (
                                <p
                                  className="mt-1 text-[11px] text-red-600"
                                  data-testid={`dc-import-row-${index}-clash`}
                                >
                                  {t(
                                    'dataContract.addDataContract.import.clashNameUsed'
                                  )}
                                </p>
                              )}
                              {!row.included &&
                                applyMode === 'append' &&
                                existingNames.has(row.propertyName.trim()) && (
                                  <p
                                    className="mt-1 text-[11px] text-muted"
                                    data-testid={`dc-import-row-${index}-exists`}
                                  >
                                    {t(
                                      'dataContract.addDataContract.import.clashLeftOut',
                                      {
                                        type:
                                          existingTypes.get(
                                            row.propertyName.trim()
                                          ) ?? '',
                                      }
                                    )}
                                    {existingTypes.get(
                                      row.propertyName.trim()
                                    ) &&
                                      row.logicalType &&
                                      existingTypes.get(
                                        row.propertyName.trim()
                                      ) !== row.logicalType && (
                                        <span
                                          className="ml-1.5 font-medium text-amber-700"
                                          data-testid={`dc-import-row-${index}-type-differs`}
                                        >
                                          {t(
                                            'dataContract.addDataContract.import.clashDifferentType',
                                            { type: row.logicalType }
                                          )}
                                        </span>
                                      )}
                                  </p>
                                )}
                              {(rowWarnings[index] ?? [])
                                .filter((w) => !isTypeNote(w.code))
                                .map((w, wi) => (
                                  <p
                                    key={`${w.code}-${wi}`}
                                    className="mt-1 text-[11px] text-amber-700"
                                    data-testid={`dc-import-row-${index}-warning`}
                                  >
                                    {isRenameWarning(w.code)
                                      ? t(
                                          'dataContract.addDataContract.import.renamedFrom',
                                          { name: w.property ?? '' }
                                        )
                                      : getWarningText(w)}
                                  </p>
                                ))}
                            </td>
                            <td
                              className={`px-3 py-2 ${CARD_CELL}`}
                              data-label={t(
                                'dataContract.addDataContract.labels.logicalType'
                              )}
                            >
                              <Dropdown
                                portal
                                size="sm"
                                value={row.logicalType || null}
                                onChange={(value) =>
                                  updateRow(index, { logicalType: value })
                                }
                                options={LOGICAL_TYPES.map((lt) => ({
                                  value: lt.value,
                                  label: lt.label,
                                }))}
                                placeholder={t(
                                  'dataContract.addDataContract.import.typePlaceholder'
                                )}
                                ariaLabel={t(
                                  'dataContract.addDataContract.labels.logicalType'
                                )}
                                className="w-full min-w-[120px]"
                                data-testid={`dc-import-row-${index}-type`}
                              />
                              {(rowWarnings[index] ?? []).some((w) =>
                                isTypeNote(w.code)
                              ) && (
                                <span
                                  className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700"
                                  title={(rowWarnings[index] ?? [])
                                    .filter((w) => isTypeNote(w.code))
                                    .map((w) => getWarningText(w))
                                    .join(' ')}
                                  data-testid={`dc-import-row-${index}-guessed`}
                                >
                                  {t(
                                    'dataContract.addDataContract.import.guessed'
                                  )}
                                </span>
                              )}
                            </td>
                            <td
                              className={`px-3 py-2 w-[200px] min-w-[200px] max-md:w-auto max-md:min-w-0 ${CARD_CELL}`}
                              data-label={t(
                                'dataContract.addDataContract.labels.constraints'
                              )}
                            >
                              <div className="flex flex-nowrap items-center gap-1">
                                {AVAILABLE_CONSTRAINTS.filter((c) =>
                                  row.constraints.includes(c.value)
                                ).map((c) => (
                                  <button
                                    key={c.value}
                                    type="button"
                                    onClick={() =>
                                      toggleConstraint(index, c.value)
                                    }
                                    aria-label={`${constraintLabel(c.value)} (${t('buttons.delete')})`}
                                    title={t('buttons.delete')}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium text-white whitespace-nowrap ${
                                      c.color || 'bg-gray-400'
                                    }`}
                                    data-testid={`dc-import-row-${index}-constraint-${c.value}`}
                                  >
                                    {constraintLabel(c.value)} {'\u00d7'}
                                  </button>
                                ))}
                                {AVAILABLE_CONSTRAINTS.some(
                                  (c) => !row.constraints.includes(c.value)
                                ) && (
                                  <Dropdown
                                    portal
                                    size="sm"
                                    value={null}
                                    onChange={(value) =>
                                      toggleConstraint(index, value)
                                    }
                                    options={AVAILABLE_CONSTRAINTS.filter(
                                      (c) => !row.constraints.includes(c.value)
                                    ).map((c) => ({
                                      value: c.value,
                                      label: constraintLabel(c.value),
                                    }))}
                                    placeholder="+"
                                    ariaLabel={t(
                                      'dataContract.addDataContract.import.addConstraint'
                                    )}
                                    className="w-[64px] shrink-0"
                                    panelClassName="w-44"
                                    data-testid={`dc-import-row-${index}-add-constraint`}
                                  />
                                )}
                              </div>
                            </td>
                            <td
                              className={`px-3 py-2 text-[12px] text-muted break-words ${CARD_CELL}`}
                              data-label={t(
                                'dataContract.addDataContract.labels.exampleValues'
                              )}
                            >
                              {examples.length > 0 ? (
                                <span
                                  data-testid={`dc-import-row-${index}-examples`}
                                >
                                  {examples.join(', ')}
                                </span>
                              ) : (
                                '-'
                              )}
                            </td>
                          </>
                        )}
                      </DraggableRow>
                    );
                  })}
                </Reorder.Group>
              </table>
            </div>
            <p className="text-[11px] text-muted">
              {t('dataContract.addDataContract.import.constraintsNotImported')}
            </p>

            {/* Always in reach: the way back, the reset and the action */}
            <div
              className="sticky -bottom-6 z-10 -mx-6 -mb-6 flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-white px-6 py-3"
              data-testid="dc-import-bar"
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmingReset(true)}
                  disabled={!modified}
                  className="flex items-center justify-center gap-2 h-[44px] px-4 bg-white border border-gray-200 hover:border-primary hover:text-primary rounded-[8px] text-[14px] font-medium text-ink transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-gray-200 disabled:hover:text-ink"
                  data-testid="dc-import-reset"
                >
                  <RotateCcw className="w-4 h-4" />
                  {t('dataContract.addDataContract.import.reset')}
                </button>
                {blockedKey && (
                  <p
                    className="flex flex-wrap items-center gap-2 text-[13px] text-amber-700"
                    data-testid="dc-import-blocked-reason"
                  >
                    <span>
                      {t(`dataContract.addDataContract.import.${blockedKey}`, {
                        count: incompleteCount,
                      })}
                    </span>
                    {blockedKey === 'blockedIncomplete' && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          setFilter('attention');
                        }}
                        className="font-medium underline underline-offset-2 hover:text-primary"
                        data-testid="dc-import-show-incomplete"
                      >
                        {t('dataContract.addDataContract.import.showThem')}
                      </button>
                    )}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setStep('upload');
                    setProposal(null);
                  }}
                  className="flex items-center justify-center gap-2 h-[44px] px-4 bg-white border border-gray-200 hover:bg-gray-50 rounded-[8px] text-[14px] font-medium text-muted transition-colors"
                  data-testid="dc-import-back-to-upload"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('dataContract.addDataContract.import.back')}
                </button>
                <button
                  type="button"
                  onClick={handleApplyImpl}
                  disabled={!readyToApply}
                  className="flex items-center justify-center gap-2 h-[44px] px-5 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[8px] text-[14px] font-medium transition-colors"
                  data-testid="dc-import-apply"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {applyMode === 'replace'
                    ? t(
                        'dataContract.addDataContract.import.applyReplaceCount',
                        { count: summary.included }
                      )
                    : t(
                        'dataContract.addDataContract.import.applyAppendCount',
                        { count: summary.included }
                      )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      {confirmingReset && (
        <ConfirmationModal
          variant="warning"
          title={t('dataContract.addDataContract.import.resetTitle')}
          message={t('dataContract.addDataContract.import.resetMessage')}
          confirmLabel={t('dataContract.addDataContract.import.reset')}
          cancelLabel={t('buttons.cancel')}
          onConfirm={resetChanges}
          onClose={() => setConfirmingReset(false)}
        />
      )}
      {confirmingReplace && (
        <ConfirmationModal
          variant="warning"
          title={t(
            'dataContract.addDataContract.import.confirmReplaceColumnsTitle'
          )}
          message={t(
            'dataContract.addDataContract.import.confirmReplaceColumns'
          )}
          confirmLabel={t('buttons.continue')}
          cancelLabel={t('buttons.cancel')}
          onConfirm={applyReplaceMode}
          onClose={() => setConfirmingReplace(false)}
        />
      )}
    </>
  );
};
