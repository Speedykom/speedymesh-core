import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Table2,
  UploadCloud,
  X,
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Info,
} from 'lucide-react';
import {
  UploadZone,
  type UploadZoneFile,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
import Input from '@/common/components/ui/Input/Input';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { getUploadErrorMessage } from '@/common/utils/uploadError';
import { isValidObjectOrPropertyName } from '@/common/utils/formValidators';
import { useImportSchemaFileMutation } from '../data-contract';
import { LOGICAL_TYPES, AVAILABLE_CONSTRAINTS } from '../utils/constants';
import { translateImportWarning } from '../utils/helpers';
import type {
  SchemaImportProposal,
  ImportWarningItem,
  ImportApplyPayload,
  Property,
} from '../interface';

/** One column row in the review table. */
interface DetectedColumn {
  propertyName: string;
  logicalType: string;
  constraints: string[];
  sourceName: string;
  included: boolean;
}

interface ImportSchemaFromFileProps {
  onApply: (payload: ImportApplyPayload) => void;
  onCancel: () => void;
  existingProperties: Property[];
}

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

export const ImportSchemaFromFile: React.FC<ImportSchemaFromFileProps> = ({
  onApply,
  onCancel,
  existingProperties,
}) => {
  const { t } = useTranslation();
  const [importSchemaFile, { isLoading: isImporting }] =
    useImportSchemaFileMutation();

  // --- wizard state --- no mode picker: schema import is always a data file.
  const [step, setStep] = useState<'upload' | 'review'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // --- review state ---
  const [proposal, setProposal] = useState<SchemaImportProposal | null>(null);
  const [rows, setRows] = useState<DetectedColumn[]>([]);
  const [applyMode, setApplyMode] = useState<'replace' | 'append'>('append');
  const [collisionResolutions, setCollisionResolutions] = useState<
    Record<string, 'skip' | 'rename'>
  >({});
  const [renamedCollisions, setRenamedCollisions] = useState<
    Record<string, string>
  >({});
  const [confirmingReplace, setConfirmingReplace] = useState(false);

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
    setProposal(null);
    setRows([]);
    setApplyMode('append');
    setCollisionResolutions({});
    setRenamedCollisions({});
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
    setStep('upload');
  };

  const handleDropRejected = () => {
    setFile(null);
    setUploadError(t('dataContract.addDataContract.import.errors.invalidFile'));
  };

  // --- upload + preview ---
  const handleUpload = async () => {
    if (!file) {
      setUploadError(
        t('dataContract.addDataContract.import.errors.chooseFile')
      );
      return;
    }
    setUploadError(null);
    const formData = new FormData();
    formData.append('uploadedFile', file);
    try {
      const result = await importSchemaFile(formData).unwrap();
      setProposal(result);
      const columns =
        result.properties && result.properties.length > 0
          ? result.properties.map(proposalAsRow)
          : [];
      setRows(columns);
      setApplyMode('append');
      setCollisionResolutions({});
      setRenamedCollisions({});
      setStep('review');
    } catch (err) {
      setUploadError(
        getUploadErrorMessage(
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

  const toggleIncluded = (index: number) => {
    updateRow(index, { included: !rows[index].included });
  };

  const setRowName = (index: number, name: string) => {
    updateRow(index, { propertyName: name });
  };

  const toggleLogicalType = (index: number, type: string) => {
    updateRow(index, {
      logicalType: rows[index].logicalType === type ? '' : type,
    });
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
    setCollisionResolutions({});
    setRenamedCollisions({});
  };

  const setApplyModeWith = (next: 'replace' | 'append') => {
    if (next === 'replace' && existingProperties.length > 0) {
      setConfirmingReplace(true);
      return;
    }
    setApplyMode(next);
    setCollisionResolutions({});
    setRenamedCollisions({});
  };

  const resolveCollision = (name: string, choice: 'skip' | 'rename') => {
    // Each collision keeps its own resolution: resolving one must never
    // clear another.
    setCollisionResolutions((prev) => ({ ...prev, [name]: choice }));
  };

  const setRenamedCollisionName = (name: string, value: string) => {
    setRenamedCollisions((prev) => ({ ...prev, [name]: value }));
  };

  // --- derived review data ---
  // Exact match throughout: "id" and "ID" are different fields to the real
  // validation engine, so an imported column never collides with an existing
  // property of a different case -- it is simply a new, distinct property.
  const existingNames = useMemo(
    () => new Set((existingProperties || []).map((p) => p.name)),
    [existingProperties]
  );

  const collisionNames = useMemo(
    () =>
      new Set(
        rows
          .filter((r) => r.included && r.propertyName.trim())
          .map((r) => r.propertyName.trim())
          .filter((n) => existingNames.has(n))
      ),
    [rows, existingNames]
  );

  // warnings for the review banner — never decoration, always surfaced
  const warnings = proposal?.warnings?.length ? proposal.warnings : [];

  // The effective name a row will land on at apply time: renamed collisions
  // use the value typed in the collision banner (falling back to the original),
  // everything else keeps its editable name.
  const rowsResolved = useMemo(
    () =>
      rows.map((row) => {
        if (!row.included) return row;
        const key = row.propertyName.trim();
        const renamed = renamedCollisions[key];
        return renamed && renamed.trim()
          ? { ...row, propertyName: renamed.trim() }
          : row;
      }),
    [rows, renamedCollisions]
  );

  const collisionsUnresolved =
    applyMode === 'append' &&
    [...collisionNames].some((name) => {
      const choice = collisionResolutions[name];
      if (!choice) return true;
      if (choice === 'rename') {
        const renamed = renamedCollisions[name]?.trim();
        if (!renamed) return true;
        // A rename target that already exists elsewhere isn't a resolution.
        if (existingNames.has(renamed)) return true;
      }
      return false;
    });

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

    // Append: collision resolution is only honored for names that still clash
    // with an existing contract column at apply time. Never silently duplicate:
    // anything that would collide is skipped, renamed on request, or suffixed
    // (default) so the form never receives a list with a repeated name.
    const taken = new Set(existingNames);
    const props = included.flatMap((r) => {
      const original = r.propertyName.trim();
      const collides = existingNames.has(original);
      const choice = collisionResolutions[original];

      if (collides && choice === 'skip') return [];

      let finalName = original;
      if (collides && choice === 'rename') {
        finalName = renamedCollisions[original]?.trim() || original;
      }

      if (!collides && choice === 'skip') {
        // no longer a collision (name was edited); keep the row
      }
      if (!collides && choice === 'rename') {
        // keep the renamed value even if the collision cleared? No — the
        // banner only lists real collisions; a cleared collision should
        // just take the edited row name.
        finalName = original;
      }

      const uniqueName = makeNameUnique(finalName, taken);
      return [
        {
          name: uniqueName,
          logicalType: r.logicalType,
          constraints: r.constraints,
        },
      ];
    });

    onApply({
      properties: props,
      replaceAll: false,
      schemaName: proposal?.schema_name,
      physicalType: proposal?.physical_type,
    });
    handleCancel();
  };

  const getWarningText = (w: ImportWarningItem) => translateImportWarning(w, t);

  return (
    <>
      <div
        className="mt-4 border border-hairline rounded-[8px] bg-white p-5 space-y-5"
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
            {file && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={isImporting}
                  className="flex items-center gap-2 h-[34px] px-4 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                  data-testid="dc-import-upload"
                >
                  {isImporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UploadCloud className="w-3.5 h-3.5" />
                  )}
                  {t('dataContract.addDataContract.import.uploadAndPreview')}
                </button>
              </div>
            )}
          </div>
        )}
        {/* Review */}
        {step === 'review' && (
          <div className="space-y-5">
            {/* Warnings — collapsible so long lists don't force scrolling */}
            {warnings.length > 0 && (
              <details className="p-3 bg-amber-50 border border-amber-200 rounded-[8px] text-[12px] text-amber-800">
                <summary className="flex items-center gap-2 cursor-pointer font-medium">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  {t('dataContract.addDataContract.import.warningsTitle', {
                    count: warnings.length,
                  })}
                </summary>
                <div className="space-y-1 mt-2 max-h-40 overflow-y-auto">
                  {warnings.map((w, i) => (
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
                </span>
              </div>
            )}

            {/* Apply mode */}
            <div>
              <label className="block text-[13px] font-medium text-ink mb-2">
                {t('dataContract.addDataContract.labels.applyMode')}
              </label>
              <div className="flex flex-wrap gap-2">
                {(['append', 'replace'] as const).map((am) => {
                  const selected = applyMode === am;
                  return (
                    <button
                      key={am}
                      type="button"
                      onClick={() => setApplyModeWith(am)}
                      aria-pressed={selected}
                      className={`flex items-center gap-1.5 px-3 h-[32px] rounded-[6px] border text-[12px] font-medium transition-colors ${
                        selected
                          ? 'border-primary bg-primary/8 text-primary'
                          : 'border-hairline text-muted hover:border-primary hover:text-primary'
                      }`}
                      data-testid={`dc-import-apply-${am}`}
                    >
                      {t(
                        `dataContract.addDataContract.import.applyModes.${am}`
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            {/* Review table */}
            <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-200 rounded-[8px] text-[12px] text-blue-800">
              <Info className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                {t(
                  'dataContract.addDataContract.import.constraintsNotImported'
                )}
              </span>
            </div>
            <div className="border border-hairline rounded-[8px] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="w-10 px-3 py-3 text-center">
                      <span className="sr-only">
                        {t('dataContract.addDataContract.labels.include')}
                      </span>
                    </th>
                    <th className="text-left px-3 py-3 text-[12px] font-medium text-muted">
                      {t('dataContract.addDataContract.labels.propertyName')}
                    </th>
                    <th className="text-left px-3 py-3 text-[12px] font-medium text-muted">
                      {t('dataContract.addDataContract.labels.logicalType')}
                    </th>
                    <th className="text-left px-3 py-3 text-[12px] font-medium text-muted">
                      {t('dataContract.addDataContract.labels.constraints')}
                    </th>
                    <th className="px-3 py-3 text-[12px] font-medium text-muted">
                      {t('dataContract.addDataContract.labels.originalColumn')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {rows.map((row, index) => {
                    const invalid =
                      row.included &&
                      (!row.propertyName.trim() ||
                        !isValidObjectOrPropertyName(row.propertyName.trim(), t)
                          .isValid ||
                        !row.logicalType);
                    const collides =
                      row.included &&
                      collisionNames.has(row.propertyName.trim());
                    return (
                      <tr
                        key={`${row.sourceName}-${index}`}
                        className={`${row.included ? '' : 'opacity-50'} ${
                          invalid
                            ? 'bg-red-50/50'
                            : collides
                              ? 'bg-amber-50/40'
                              : ''
                        }`}
                        data-testid={`dc-import-row-${index}`}
                      >
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={row.included}
                            onChange={() => toggleIncluded(index)}
                            className="w-4 h-4 accent-primary"
                            data-testid={`dc-import-row-${index}-include`}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <Input
                            type="text"
                            value={row.propertyName}
                            onChange={(e) => setRowName(index, e.target.value)}
                            className="w-full min-w-[140px]"
                            data-testid={`dc-import-row-${index}-name`}
                            error={
                              row.included &&
                              row.propertyName.trim() &&
                              !isValidObjectOrPropertyName(
                                row.propertyName.trim(),
                                t
                              ).isValid
                                ? isValidObjectOrPropertyName(
                                    row.propertyName.trim(),
                                    t
                                  ).errorMessage
                                : undefined
                            }
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[220px]">
                            {LOGICAL_TYPES.map((lt) => {
                              const isSelected = row.logicalType === lt.value;
                              return (
                                <button
                                  key={lt.value}
                                  type="button"
                                  onClick={() =>
                                    toggleLogicalType(index, lt.value)
                                  }
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors ${
                                    isSelected
                                      ? 'text-white ' +
                                        (lt.color || 'bg-gray-400')
                                      : 'bg-gray-100 text-muted hover:bg-gray-200'
                                  }`}
                                  data-testid={`dc-import-row-${index}-type-${lt.value}`}
                                >
                                  {lt.label}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1 max-w-[180px]">
                            {AVAILABLE_CONSTRAINTS.map((c) => {
                              const isSelected = row.constraints.includes(
                                c.value
                              );
                              return (
                                <button
                                  key={c.value}
                                  type="button"
                                  onClick={() =>
                                    toggleConstraint(index, c.value)
                                  }
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors ${
                                    isSelected
                                      ? 'text-white ' +
                                        (c.color || 'bg-gray-400')
                                      : 'bg-gray-100 text-muted hover:bg-gray-200'
                                  }`}
                                  data-testid={`dc-import-row-${index}-constraint-${c.value}`}
                                >
                                  {t(
                                    `dataContract.addDataContract.constraints.${c.value
                                      .toLowerCase()
                                      .replace(/\s+/g, '')}`
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {row.sourceName &&
                          row.sourceName !== row.propertyName ? (
                            <span className="text-[11px] text-muted">
                              {row.sourceName}
                            </span>
                          ) : (
                            <span className="text-[11px] text-gray-300">
                              {t(
                                'dataContract.addDataContract.import.sameAsName'
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Collisions (append, collapsible) */}
            {applyMode === 'append' && collisionNames.size > 0 && (
              <details
                open
                className="space-y-2 p-3 bg-amber-50 rounded-[8px] border border-amber-200"
              >
                <summary className="text-[12px] font-medium text-amber-900 cursor-pointer">
                  {t('dataContract.addDataContract.import.collisionsTitle')}
                </summary>
                {[...collisionNames].map((name) => {
                  const choice = collisionResolutions[name];
                  return (
                    <div
                      key={name}
                      className="flex items-center gap-2 flex-wrap"
                      data-testid={`dc-import-collision-${name}`}
                    >
                      <span className="text-[12px] text-amber-800 min-w-[120px]">
                        {name}
                      </span>
                      <Dropdown
                        value={choice ?? null}
                        onChange={(value) =>
                          resolveCollision(name, value as 'skip' | 'rename')
                        }
                        options={[
                          {
                            value: 'skip',
                            label: t(
                              'dataContract.addDataContract.import.collisionSkip'
                            ),
                          },
                          {
                            value: 'rename',
                            label: t(
                              'dataContract.addDataContract.import.collisionRename'
                            ),
                          },
                        ]}
                        placeholder={t(
                          'dataContract.addDataContract.import.collisionDefault'
                        )}
                        className="w-56"
                        data-testid={`dc-import-collision-${name}-select`}
                      />
                      {choice === 'rename' && (
                        <input
                          type="text"
                          value={renamedCollisions[name] ?? ''}
                          onChange={(e) =>
                            setRenamedCollisionName(name, e.target.value)
                          }
                          placeholder={t(
                            'dataContract.addDataContract.import.collisionNewName'
                          )}
                          className="w-40 h-[30px] px-2 border border-hairline rounded-[4px] text-[12px] text-ink"
                          data-testid={`dc-import-collision-${name}-rename`}
                        />
                      )}
                    </div>
                  );
                })}
                {collisionsUnresolved && (
                  <p
                    className="text-[11px] text-amber-700"
                    data-testid="dc-import-collisions-unresolved"
                  >
                    {t(
                      'dataContract.addDataContract.import.collisionsUnresolved'
                    )}
                  </p>
                )}
              </details>
            )}

            {/* Action bar */}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep('upload');
                  setProposal(null);
                }}
                className="text-[12px] text-muted hover:text-ink flex items-center gap-1"
                data-testid="dc-import-back-to-upload"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t('dataContract.addDataContract.import.back')}
              </button>
              <button
                type="button"
                onClick={handleApplyImpl}
                disabled={!readyToApply}
                className="flex items-center gap-2 h-[34px] px-4 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid="dc-import-apply"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {applyMode === 'replace'
                  ? t('dataContract.addDataContract.import.applyReplace')
                  : t('dataContract.addDataContract.import.applyAppend')}
              </button>
            </div>
          </div>
        )}

        {/* Footer cancel */}
        {step === 'upload' && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="flex items-center gap-2 h-[34px] px-4 border border-hairline hover:bg-gray-50 text-muted rounded-[6px] text-[13px] font-medium transition-colors"
              data-testid="dc-import-cancel"
            >
              <X className="w-3.5 h-3.5" />
              {t('buttons.cancel')}
            </button>
          </div>
        )}
      </div>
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
