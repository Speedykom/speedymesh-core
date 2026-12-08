import { useState } from 'react';
import { Download } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

// A file name for today, such as "audit-trail-2026-11-26.csv".
export function csvFileName(prefix: string, now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${prefix}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}

// The file, or the file with what the backend says about its size.
export type CsvExport =
  | Blob
  | { file: Blob; limit: number; total: number; truncated: boolean };

// Downloads the CSV the caller fetches (the same rows its page shows), and
// says so when the export fails or was cut at its limit.
export function ExportCsvButton({
  download,
  isLoading,
  filePrefix,
  label,
  errorLabel,
  cutLabel,
}: {
  /** Fetches the file. */
  download: () => Promise<CsvExport>;
  isLoading: boolean;
  /** The file is saved as "<prefix>-<today>.csv". */
  filePrefix: string;
  label: string;
  errorLabel: string;
  /** Says the file holds fewer rows than matched; shown when the export was cut. */
  cutLabel?: (cut: { limit: number; total: number }) => string;
}) {
  const [failed, setFailed] = useState(false);
  // Set when the file holds fewer rows than matched; it is still downloaded.
  const [cut, setCut] = useState<{ limit: number; total: number } | null>(null);

  const handleExport = async () => {
    setFailed(false);
    setCut(null);
    try {
      const result = await download();
      const file = result instanceof Blob ? result : result.file;
      if (!(result instanceof Blob) && result.truncated) {
        setCut({ limit: result.limit, total: result.total });
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = csvFileName(filePrefix);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setFailed(true);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        icon={Download}
        loading={isLoading}
        onClick={handleExport}
      >
        {label}
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-danger">
          {errorLabel}
        </p>
      )}
      {cut && cutLabel && (
        <InlineAlert
          variant="warning"
          className="max-w-sm"
          message={cutLabel(cut)}
          onDismiss={() => setCut(null)}
        />
      )}
    </div>
  );
}
