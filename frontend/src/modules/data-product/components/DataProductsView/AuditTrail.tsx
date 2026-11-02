import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { InlineLoader } from '@/common/components/ui/PageLoader';
import { Edit, History, ChevronDown } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import type {
  DataProduct,
  DataProductVersion,
} from '@/modules/data-product/interface';
import { useListDataProductYAMLVersionsQuery } from '@/modules/data-product/data-product';
import { motion, AnimatePresence } from 'framer-motion';
import DifferenceViewer from './DifferenceViewer';
import { EmptyState } from '@/common/components/ui/EmptyState';

interface AuditTrailProps {
  dataProduct: DataProduct;
}

export default function AuditTrail({ dataProduct }: AuditTrailProps) {
  const { t } = useTranslation();
  const { formatDateTime } = useDateFormat();
  const [openVersionId, setOpenVersionId] = useState<string | null>(null);

  const { data, isLoading } = useListDataProductYAMLVersionsQuery({
    id: dataProduct.id,
    objectName: `${dataProduct.name}.yaml`,
  });

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-gray-200 min-h-[463px] flex items-center justify-center">
        <InlineLoader />
      </div>
    );
  }

  const versions = data?.versions || [];
  const sortedVersions = versions
    .slice()
    .sort((a: DataProductVersion, b: DataProductVersion) => {
      const dateA = new Date(a.last_modified).getTime();
      const dateB = new Date(b.last_modified).getTime();
      if (isNaN(dateA) || isNaN(dateB)) return 0;
      return dateB - dateA;
    });

  if (sortedVersions.length < 2) {
    return (
      <EmptyState
        icon={History}
        title={t('auditTrail.noChangesTitle') || 'No Changes Yet'}
        description={
          t('auditTrail.noChangesDesc') ||
          'No configuration changes have been recorded for this data product. Changes will appear here once updates are made.'
        }
      />
    );
  }

  const entries = sortedVersions.filter(
    (_: DataProductVersion, i: number) => i < sortedVersions.length - 1
  );

  const objectName = `${dataProduct.name}.yaml`;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-4"
    >
      <div className="bg-white border border-hairline rounded-lg overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-hairline flex items-center gap-3">
          <div className="w-8 h-8 bg-primary-50 rounded-lg flex items-center justify-center shrink-0">
            <History className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-xs font-semibold text-muted uppercase tracking-wide">
              {t('auditTrail.auditTrail')}
            </p>
            <p className="text-sm font-semibold text-ink">
              {t('auditTrail.title')}
            </p>
          </div>
        </div>

        {/* Timeline entries */}
        <div className="divide-y divide-hairline">
          {entries.map((version: DataProductVersion, index: number) => {
            const isOpen = openVersionId === version.version_id;
            const lastModifiedDate = formatDateTime(version.last_modified);

            return (
              <motion.div
                key={version.version_id}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2, delay: index * 0.05 }}
              >
                {/* Row */}
                <Button
                  variant="ghost"
                  onClick={() =>
                    setOpenVersionId(isOpen ? null : version.version_id)
                  }
                  className="w-full justify-start gap-4 px-5 py-4 rounded-none text-left whitespace-normal"
                >
                  <div className="w-8 h-8 bg-gray-50 border border-hairline rounded-lg flex items-center justify-center shrink-0">
                    <Edit className="w-4 h-4 text-muted" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-ink">
                      <span className="font-semibold">{dataProduct.name}</span>{' '}
                      <span className="text-muted">
                        {t('auditTrail.update')}
                      </span>
                    </p>
                    <p className="text-xs text-muted mt-0.5">
                      {t('auditTrail.lastModified')} {lastModifiedDate}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-medium text-primary">
                      {t('auditTrail.changes')}
                    </span>
                    <motion.div
                      animate={{ rotate: isOpen ? 180 : 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <ChevronDown className="w-4 h-4 text-muted" />
                    </motion.div>
                  </div>
                </Button>

                {/* Inline diff */}
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      key="diff"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden border-t border-hairline"
                    >
                      <div className="px-5 py-5 bg-gray-50">
                        <DifferenceViewer
                          dataProductId={dataProduct.id}
                          objectName={objectName}
                          versionId={version.version_id}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>
    </motion.section>
  );
}
