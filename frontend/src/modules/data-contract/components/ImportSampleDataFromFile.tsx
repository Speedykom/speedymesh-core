import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CheckCircle2, Loader2, Table2, X } from 'lucide-react';
import {
  UploadZone,
  type UploadZoneFile,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import {
  fileTooLargeMessage,
  getUploadErrorMessage,
} from '@/common/utils/uploadError';
import { useImportSchemaFileMutation } from '../data-contract';
import { getPublicEnv } from '@/common/config/public-env';
import {
  buildImportedSampleRows,
  isSchemaStructureWarning,
  translateImportWarning,
} from '../utils/helpers';
import type { Property } from '../interface';

// Same accepted formats as schema import: a plain data file, read as rows.
const DATA_ACCEPT: Record<string, string[]> = {
  'text/csv': ['.csv'],
  'application/json': ['.json', '.ndjson'],
  'application/octet-stream': ['.parquet'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': [
    '.xlsx',
  ],
};
const maxFileSize =
  Number(getPublicEnv('NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_BYTES')) || 104857600;

interface ImportSampleDataFromFileProps {
  onApply: (rows: Record<string, any>[]) => void;
  onCancel: () => void;
  existingProperties: Property[];
}

/** Import example rows from a data file into the Sample Data step.
 *
 * This never touches the schema: the file's columns must exactly match the
 * schema already on the form (whether typed by hand or imported earlier) --
 * anything missing or extra is rejected with no partial application, so
 * example rows can never silently drift from the schema they describe. The
 * file is read as soon as it is chosen. */
export const ImportSampleDataFromFile: React.FC<
  ImportSampleDataFromFileProps
> = ({ onApply, onCancel, existingProperties }) => {
  const { t, i18n } = useTranslation();
  const [importSchemaFile, { isLoading: isImporting }] =
    useImportSchemaFileMutation();

  const [step, setStep] = useState<'upload' | 'preview'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<{
    missing: string[];
    extra: string[];
  } | null>(null);
  const [fileLabel, setFileLabel] = useState('');
  const [previewRows, setPreviewRows] = useState<Record<string, any>[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);

  const uploadZoneRef = useRef<UploadZoneHandle>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const uploadFiles: UploadZoneFile[] = file ? [{ file }] : [];

  useEffect(() => {
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [step]);

  const clearUpload = () => {
    setFile(null);
    setUploadError(null);
    setMismatch(null);
    setPreviewRows([]);
    setWarnings([]);
    uploadZoneRef.current?.clear();
  };

  const handleCancel = () => {
    clearUpload();
    onCancel();
  };

  const handleFile = (files: File[]) => {
    const chosen = files[0] ?? null;
    if (!chosen) return;
    setFile(chosen);
    setUploadError(null);
    setMismatch(null);
    // Check file size before uploading
    if (chosen && chosen.size > maxFileSize) {
      setUploadError(
        fileTooLargeMessage(t, chosen.size, maxFileSize, i18n.language)
      );
      return;
    }
    // No separate "upload" click: the file is read as soon as it is chosen.
    void runUpload(chosen);
  };

  const handleDropRejected = () => {
    setFile(null);
    setUploadError(t('dataContract.addDataContract.import.errors.invalidFile'));
  };

  const runUpload = async (chosen: File) => {
    setUploadError(null);
    setMismatch(null);
    const formData = new FormData();
    formData.append('uploadedFile', chosen);
    try {
      const proposal = await importSchemaFile(formData).unwrap();
      // Exact match: "id" and "ID" are different fields (the real validation
      // engine matches by exact name), so a file column must match a schema
      // property's case exactly, not just its letters.
      const schemaNames = new Set(existingProperties.map((p) => p.name));
      const fileNames = new Set(proposal.properties.map((p) => p.name));
      const missing = existingProperties
        .filter((p) => !fileNames.has(p.name))
        .map((p) => p.name);
      const extra = proposal.properties
        .filter((p) => !schemaNames.has(p.name))
        .map((p) => p.name);

      if (missing.length > 0 || extra.length > 0) {
        setMismatch({ missing, extra });
        return;
      }

      const rows = buildImportedSampleRows(
        proposal.sample_rows,
        existingProperties.map((p) => p.name)
      );
      setPreviewRows(rows);
      // Warnings about inferred types/metadata are schema-modeling noise here
      // (this step never types a property); rename/collision warnings stay,
      // since they explain which property actually received the file's values.
      setWarnings(
        (proposal.warnings || [])
          .filter((w) => !isSchemaStructureWarning(w.code))
          .map((w) => translateImportWarning(w, t))
      );
      setFileLabel(proposal.schema_name || chosen.name);
      setStep('preview');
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

  const handleApply = () => {
    onApply(previewRows);
    handleCancel();
  };

  return (
    <div
      className="mt-4 space-y-5 border-t border-hairline pt-5"
      ref={panelRef}
      data-testid="dc-sample-import-panel"
    >
      {step === 'upload' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-primary" />
            <p className="text-[13px] font-medium text-ink">
              {t('dataContract.addDataContract.import.sampleUploadTitle')}
            </p>
          </div>
          {!isImporting && (
            <>
              <UploadZone
                ref={uploadZoneRef}
                accept={DATA_ACCEPT}
                maxFiles={1}
                disabled={isImporting}
                files={uploadFiles}
                onDropAccepted={handleFile}
                onDropRejected={handleDropRejected}
                onRemoveFile={() => clearUpload()}
                idleLabel={t('dataContract.addDataContract.import.dataIdle')}
                dragActiveLabel={t(
                  'dataContract.addDataContract.import.dataDragActive'
                )}
                helperText={t(
                  'dataContract.addDataContract.import.sampleDataHelper'
                )}
                actionLabel={t(
                  'dataContract.addDataContract.import.chooseFile'
                )}
                error={uploadError}
              />
              <div
                className="flex flex-wrap items-center justify-center gap-2"
                data-testid="dc-sample-import-formats"
              >
                {['CSV', 'JSON', 'NDJSON', 'Parquet', 'XLSX'].map((format) => (
                  <span
                    key={format}
                    className="rounded-full border border-gray-200 bg-white px-3 py-1 text-[12px] font-medium text-muted"
                  >
                    {format}
                  </span>
                ))}
              </div>
            </>
          )}

          {isImporting && (
            <div className="space-y-3" data-testid="dc-sample-import-reading">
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

          {mismatch && (
            <InlineAlert
              variant="error"
              message={
                <span
                  className="block space-y-1"
                  data-testid="dc-sample-import-mismatch"
                >
                  <span className="block font-medium">
                    {t(
                      'dataContract.addDataContract.import.sampleMismatchTitle'
                    )}
                  </span>
                  {mismatch.missing.length > 0 && (
                    <span className="block">
                      {t(
                        'dataContract.addDataContract.import.sampleMismatchMissing',
                        { columns: mismatch.missing.join(', ') }
                      )}
                    </span>
                  )}
                  {mismatch.extra.length > 0 && (
                    <span className="block">
                      {t(
                        'dataContract.addDataContract.import.sampleMismatchExtra',
                        { columns: mismatch.extra.join(', ') }
                      )}
                    </span>
                  )}
                </span>
              }
            />
          )}

          {(mismatch || uploadError) && file && !isImporting && (
            <button
              type="button"
              onClick={() => clearUpload()}
              className="h-[44px] rounded-[8px] border border-gray-200 px-4 text-[14px] font-medium text-ink transition-colors hover:border-primary hover:text-primary"
              data-testid="dc-sample-import-try-another"
            >
              {t('dataContract.addDataContract.import.tryAnother')}
            </button>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="flex h-[44px] min-w-[120px] items-center justify-center gap-2 rounded-[8px] border border-hairline px-5 text-[14px] font-medium text-muted transition-colors hover:bg-gray-50"
              data-testid="dc-sample-import-cancel"
            >
              <X className="h-4 w-4" />
              {t('buttons.cancel')}
            </button>
          </div>
        </div>
      )}

      {step === 'preview' && (
        <div className="space-y-4">
          <div className="min-w-0" data-testid="dc-sample-import-summary">
            <p className="truncate text-[15px] font-medium leading-tight text-ink">
              {fileLabel}
            </p>
            <p className="text-[13px] text-muted">
              {t('dataContract.addDataContract.import.sampleFound', {
                count: previewRows.length,
              })}
            </p>
          </div>

          {warnings.length > 0 && (
            <details className="text-[12px] text-amber-800">
              <summary className="cursor-pointer">
                {t('dataContract.addDataContract.import.warningsTitle', {
                  count: warnings.length,
                })}
              </summary>
              <div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
                {warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </details>
          )}

          {previewRows.length > 0 && (
            <details data-testid="dc-sample-import-preview-details">
              <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">
                {t('dataContract.addDataContract.import.sampleShowRows')}
              </summary>
              <div className="mt-2">
                <div
                  className="overflow-x-auto rounded-[8px] border border-hairline"
                  data-testid="dc-sample-import-preview"
                >
                  <table className="w-full text-[12px]">
                    <thead className="bg-gray-50 text-muted">
                      <tr>
                        {existingProperties.map((p) => (
                          <th
                            key={p.name}
                            className="whitespace-nowrap px-3 py-2 text-left font-medium"
                          >
                            {p.name}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {previewRows.map((row, i) => (
                        <tr key={i}>
                          {existingProperties.map((p) => (
                            <td
                              key={p.name}
                              className="max-w-[180px] truncate px-3 py-1.5 text-ink"
                            >
                              {String(row?.[p.name] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                clearUpload();
                setStep('upload');
              }}
              className="flex h-[44px] items-center justify-center gap-2 rounded-[8px] border border-gray-200 bg-white px-4 text-[14px] font-medium text-muted transition-colors hover:bg-gray-50"
              data-testid="dc-sample-import-back"
            >
              <ArrowLeft className="h-4 w-4" />
              {t('dataContract.addDataContract.import.back')}
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={previewRows.length === 0}
              className="flex h-[44px] items-center justify-center gap-2 rounded-[8px] bg-primary px-5 text-[14px] font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
              data-testid="dc-sample-import-apply"
            >
              <CheckCircle2 className="h-4 w-4" />
              {t('dataContract.addDataContract.import.applySampleData')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
