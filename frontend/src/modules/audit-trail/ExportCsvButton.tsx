import { useTranslation } from 'react-i18next';

import { ExportCsvButton as CsvButton } from '@/common/components/ui/ExportCsvButton';
import { useLazyExportAuditLogsQuery } from '@/common/redux/auditLogApi';
import type { AuditFilters } from './filters';

interface ExportCsvButtonProps {
  filters: AuditFilters;
}

// Downloads the CSV of exactly what the page shows: the same search and
// filters as the list, within the viewer's scope (the backend applies that).
export default function ExportCsvButton({ filters }: ExportCsvButtonProps) {
  const { t, i18n } = useTranslation();
  const [exportCsv, { isFetching }] = useLazyExportAuditLogsQuery();

  return (
    <CsvButton
      download={() => exportCsv(filters).unwrap()}
      isLoading={isFetching}
      filePrefix="audit-trail"
      label={t('auditTrailModule.exportCsv')}
      errorLabel={t('auditTrailModule.exportError')}
      cutLabel={(cut) =>
        t('auditTrailModule.exportCut', {
          limit: cut.limit.toLocaleString(i18n.language),
          total: cut.total.toLocaleString(i18n.language),
        })
      }
    />
  );
}
