import { useState } from 'react';
import {
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
} from '@/modules/data-product/data-product';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { motion } from 'framer-motion';
import { Status } from '@/common/components/ui/Status';
import { Users, AlertTriangle } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';

interface AccessRequestHistoryItem {
  id: string;
  requester_name: string;
  requester_type: string;
  purpose: string;
  status: string;
  created_at: string;
  access_scope: string;
}

export default function AccessHistoryTable({ dpId }: { dpId: string }) {
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const { data, isLoading, refetch } = useGetAccessHistoryQuery(dpId, {
    refetchOnMountOrArgChange: true,
  });
  const [revokeAccess] = useRevokeAccessMutation();
  const [showRevokeConfirmation, setShowRevokeConfirmation] = useState(false);
  const [requestToRevoke, setRequestToRevoke] = useState<string | null>(null);

  const handleRevokeClick = (requestId: string) => {
    setRequestToRevoke(requestId);
    setShowRevokeConfirmation(true);
  };

  const confirmRevoke = async () => {
    if (!requestToRevoke) return;
    await revokeAccess({ dpId, requestId: requestToRevoke });
    await refetch();
    setShowRevokeConfirmation(false);
    setRequestToRevoke(null);
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-gray-200 min-h-[463px] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const historyItems = (data?.history ?? []).filter(
    (r: { status: string }) => r.status !== 'PENDING'
  );

  if (historyItems.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={t('dataProductAccessHistory.emptyTitle') || 'No Access Requests'}
        description={
          t('dataProductAccessHistory.emptyDesc') ||
          'No access requests have been made for this data product yet. Approved and denied requests will appear here.'
        }
      />
    );
  }

  return (
    <>
      <div className="rounded-lg border border-hairline overflow-hidden">
        {/* Table header */}
        <div className="grid grid-cols-[1fr_1fr_2fr_1fr_1fr_auto] bg-gray-50 border-b border-hairline">
          {[
            t('dataProductAccessHistory.requester'),
            t('dataProductAccessHistory.type'),
            t('dataProductAccessHistory.purpose'),
            t('dataProductAccessHistory.status'),
            t('dataProductAccessHistory.date'),
            t('dataProductAccessHistory.actions'),
          ].map((label) => (
            <div
              key={label}
              className="px-4 py-3 text-[11px] font-semibold text-muted uppercase tracking-wide"
            >
              {label}
            </div>
          ))}
        </div>

        {/* Rows */}
        <div className="divide-y divide-hairline">
          {historyItems.map(
            (request: AccessRequestHistoryItem, index: number) => (
              <motion.div
                key={request.id}
                className="grid grid-cols-[1fr_1fr_2fr_1fr_1fr_auto] hover:bg-gray-50 transition-colors duration-150"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: index * 0.04 }}
              >
                <div className="px-4 py-3.5 text-sm font-medium text-ink flex items-center">
                  {request.requester_name}
                </div>
                <div className="px-4 py-3.5 text-sm text-muted flex items-center capitalize">
                  {request.requester_type?.toLowerCase() || '—'}
                </div>
                <div className="px-4 py-3.5 text-sm text-muted leading-relaxed flex items-center">
                  {request.purpose || '—'}
                </div>
                <div className="px-4 py-3.5 flex items-center">
                  <Status
                    status={request.status}
                    label={
                      request.status.charAt(0) +
                      request.status.slice(1).toLowerCase()
                    }
                  />
                </div>
                <div className="px-4 py-3.5 text-sm text-muted whitespace-nowrap flex items-center">
                  {formatDate(request.created_at)}
                </div>
                <div className="px-4 py-3.5 flex items-center">
                  {request.status === 'APPROVED' ? (
                    <Button
                      variant="outline-danger"
                      size="sm"
                      onClick={() => handleRevokeClick(request.id)}
                    >
                      {t('dataProductAccessHistory.revoke')}
                    </Button>
                  ) : (
                    <span className="text-muted text-sm">—</span>
                  )}
                </div>
              </motion.div>
            )
          )}
        </div>
      </div>

      {/* Revoke confirmation: the shared confirmation popup */}
      {showRevokeConfirmation && (
        <ConfirmationModal
          variant="danger"
          icon={<AlertTriangle className="w-6 h-6" />}
          title={t('dataProductAccessHistory.revokeConfirmation.title')}
          message={t('dataProductAccessHistory.revokeConfirmation.message')}
          confirmLabel={t(
            'dataProductAccessHistory.revokeConfirmation.confirmButton'
          )}
          cancelLabel={t('buttons.cancel')}
          onConfirm={confirmRevoke}
          onClose={() => setShowRevokeConfirmation(false)}
        />
      )}
    </>
  );
}
