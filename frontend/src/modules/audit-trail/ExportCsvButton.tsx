import React from 'react';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Button from '@/common/components/ui/Button';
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
  const { t } = useTranslation();
  const [exportCsv, { isFetching }] = useLazyExportAuditLogsQuery();
  const [failed, setFailed] = React.useState(false);

  const handleExport = async () => {
    setFailed(false);
    try {
      const file = await exportCsv(filters).unwrap();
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
    </div>
  );
}
