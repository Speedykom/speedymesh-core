import React from 'react';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useLazyExportAuditLogsQuery } from '@/common/redux/auditLogApi';
import type { AuditFilters } from './filters';

interface ExportCsvButtonProps {
  filters: AuditFilters;
}

function fileName(now: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `audit-trail-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}

// Downloads the CSV of exactly what the page shows: the same search and
// filters as the list, within the viewer's scope (the backend applies that).
export default function ExportCsvButton({ filters }: ExportCsvButtonProps) {
  const { t, i18n } = useTranslation();
  const [exportCsv, { isFetching }] = useLazyExportAuditLogsQuery();
  const [failed, setFailed] = React.useState(false);
  // Set when the file holds fewer events than matched. It is still downloaded:
  // the user gets the partial file and is told it is partial.
  const [cut, setCut] = React.useState<{ limit: number; total: number } | null>(
    null
  );

  const handleExport = async () => {
    setFailed(false);
    setCut(null);
    try {
      const { file, limit, total, truncated } =
        await exportCsv(filters).unwrap();
      if (truncated) setCut({ limit, total });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName(new Date());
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
        loading={isFetching}
        onClick={handleExport}
      >
        {t('auditTrailModule.exportCsv')}
      </Button>
      {failed && (
        <p role="alert" className="text-xs text-danger">
          {t('auditTrailModule.exportError')}
        </p>
      )}
      {cut && (
        <InlineAlert
          variant="warning"
          className="max-w-sm"
          message={t('auditTrailModule.exportCut', {
            limit: cut.limit.toLocaleString(i18n.language),
            total: cut.total.toLocaleString(i18n.language),
          })}
          onDismiss={() => setCut(null)}
        />
      )}
    </div>
  );
}
