import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Table2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  UploadZone,
  type UploadZoneFile,
  type UploadZoneHandle,
} from '@/common/components/ui/UploadZone';
import { getUploadErrorMessage } from '@/common/utils/uploadError';
import { useImportSchemaFileMutation } from '../data-contract';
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
 * example rows can never silently drift from the schema they describe. */
export const ImportSampleDataFromFile: React.FC<
  ImportSampleDataFromFileProps
> = ({ onApply, onCancel, existingProperties }) => {
  const { t } = useTranslation();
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
  };

  const handleDropRejected = () => {
    setFile(null);
    setUploadError(t('dataContract.addDataContract.import.errors.invalidFile'));
  };

  const handleUpload = async () => {
    if (!file) {
      setUploadError(
        t('dataContract.addDataContract.import.errors.chooseFile')
      );
      return;
    }
    setUploadError(null);
    setMismatch(null);
    const formData = new FormData();
    formData.append('uploadedFile', file);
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
      setFileLabel(proposal.schema_name || file.name);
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
      className="mt-4 border border-hairline rounded-[8px] bg-white p-5 space-y-5"
      ref={panelRef}
    >
      {step === 'upload' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Table2 className="w-4 h-4 text-primary" />
            <p className="text-[13px] font-medium text-ink">
              {t('dataContract.addDataContract.import.sampleUploadTitle')}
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
            helperText={t(
              'dataContract.addDataContract.import.sampleDataHelper'
            )}
            actionLabel={t('dataContract.addDataContract.import.chooseFile')}
            error={uploadError}
          />

          {mismatch && (
            <div
              className="p-3 bg-red-50 border border-red-200 rounded-[8px] text-[12px] text-red-700 space-y-1"
              data-testid="dc-sample-import-mismatch"
            >
              <p className="font-medium">
                {t('dataContract.addDataContract.import.sampleMismatchTitle')}
              </p>
              {mismatch.missing.length > 0 && (
                <p>
                  {t(
                    'dataContract.addDataContract.import.sampleMismatchMissing',
                    { columns: mismatch.missing.join(', ') }
                  )}
                </p>
              )}
              {mismatch.extra.length > 0 && (
                <p>
                  {t(
                    'dataContract.addDataContract.import.sampleMismatchExtra',
                    { columns: mismatch.extra.join(', ') }
                  )}
                </p>
              )}
            </div>
          )}

          {file && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleUpload}
                disabled={isImporting}
                className="flex items-center gap-2 h-[34px] px-4 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid="dc-sample-import-upload"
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

      {step === 'preview' && (
        <div className="space-y-4">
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
                  <p key={i}>{w}</p>
                ))}
              </div>
            </details>
          )}

          <div className="flex items-center gap-2 p-3 bg-gray-50 rounded-[8px] text-[12px] text-ink/75">
            <Table2 className="w-4 h-4 text-primary shrink-0" />
            <span className="truncate">
              {t('dataContract.addDataContract.import.sampleProposal', {
                name: fileLabel,
                count: previewRows.length,
              })}
            </span>
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => setStep('upload')}
              className="text-[12px] text-muted hover:text-ink flex items-center gap-1"
              data-testid="dc-sample-import-back"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t('dataContract.addDataContract.import.back')}
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={previewRows.length === 0}
              className="flex items-center gap-2 h-[34px] px-4 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
              data-testid="dc-sample-import-apply"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t('dataContract.addDataContract.import.applySampleData')}
            </button>
          </div>
        </div>
      )}

      {step === 'upload' && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={handleCancel}
            className="flex items-center gap-2 h-[34px] px-4 border border-hairline hover:bg-gray-50 text-muted rounded-[6px] text-[13px] font-medium transition-colors"
            data-testid="dc-sample-import-cancel"
          >
            <X className="w-3.5 h-3.5" />
            {t('buttons.cancel')}
          </button>
        </div>
      )}
    </div>
  );
};
