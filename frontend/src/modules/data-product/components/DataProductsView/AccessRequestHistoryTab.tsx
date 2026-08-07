import { Fragment, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import {
  useGetAccessHistoryQuery,
  useRevokeAccessMutation,
} from '@/modules/data-product/data-product';
import {
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Text,
  Title,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Status } from '@/common/components/ui/Status';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Users, AlertTriangle } from 'lucide-react';

interface AccessRequestHistoryItem {
  id: string;
  requester_name: string;
  requester_type: string;
  purpose: string;
  status: string;
  created_at: string;
  access_scope: string;
}

function StatusBadge({ status }: { status: string }) {
  const s = status.toUpperCase();
  const styles: Record<string, string> = {
    APPROVED: 'bg-green-50 text-green-700 border-green-200',
    DENIED: 'bg-red-50 text-red-600 border-red-200',
    REVOKED: 'bg-amber-50 text-amber-700 border-amber-200',
    PENDING: 'bg-blue-50 text-blue-700 border-blue-200',
  };
  const dots: Record<string, string> = {
    APPROVED: 'bg-green-500',
    DENIED: 'bg-red-500',
    REVOKED: 'bg-amber-500',
    PENDING: 'bg-blue-500',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize ${styles[s] ?? 'bg-[#f5f3f4] text-[#717171] border-[#ebe6e8]'}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${dots[s] ?? 'bg-[#717171]'}`}
      />
      {status.toLowerCase()}
    </span>
  );
}

function formatDate(dateStr: string) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AccessHistoryTable({ dpId }: { dpId: string }) {
  const { t } = useTranslation();
  const { data, isLoading, refetch } = useGetAccessHistoryQuery(dpId, {
    refetchOnMountOrArgChange: true,
  });
  const [revokeAccess] = useRevokeAccessMutation();
  const [showRevokeConfirmation, setShowRevokeConfirmation] = useState(false);
  const [requestToRevoke, setRequestToRevoke] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);

  const handleRevokeClick = (requestId: string) => {
    setRequestToRevoke(requestId);
    setShowRevokeConfirmation(true);
  };

  const confirmRevoke = async () => {
    if (!requestToRevoke) return;
    setRevoking(true);
    await revokeAccess({ dpId, requestId: requestToRevoke });
    await refetch();
    setRevoking(false);
    setShowRevokeConfirmation(false);
    setRequestToRevoke(null);
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[463px] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const historyItems = (data?.history ?? []).filter(
    (r: { status: string }) => r.status !== 'PENDING'
  );

  if (historyItems.length === 0) {
    return (
      <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
        <div className="flex flex-col items-center text-center w-[437px] px-4">
          <div className="w-24 h-24 bg-teal-50 rounded-[16px] flex items-center justify-center mb-8">
            <Users className="w-12 h-12 text-teal-600" />
          </div>
          <h3
            className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
            style={{ letterSpacing: '-0.6px' }}
          >
            {t('dataProductAccessHistory.emptyTitle') || 'No Access Requests'}
          </h3>
          <p className="text-[15px] text-[#6b7280] leading-6">
            {t('dataProductAccessHistory.emptyDesc') ||
              'No access requests have been made for this data product yet. Approved and denied requests will appear here.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-lg border border-[#ebe6e8] overflow-hidden">
        {/* Table header */}
        <div className="grid grid-cols-[1fr_1fr_2fr_1fr_1fr_auto] bg-[#f9fafb] border-b border-[#ebe6e8]">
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
              className="px-4 py-3 text-[11px] font-semibold text-[#717171] uppercase tracking-wide"
            >
              {label}
            </div>
          ))}
        </div>

        {/* Rows */}
        <div className="divide-y divide-[#ebe6e8]">
          {historyItems.map(
            (request: AccessRequestHistoryItem, index: number) => (
              <motion.div
                key={request.id}
                className="grid grid-cols-[1fr_1fr_2fr_1fr_1fr_auto] hover:bg-[#f9fafb] transition-colors duration-150"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: index * 0.04 }}
              >
                <div className="px-4 py-3.5 text-sm font-medium text-[#0b0b0b] flex items-center">
                  {request.requester_name}
                </div>
                <div className="px-4 py-3.5 text-sm text-[#717171] flex items-center capitalize">
                  {request.requester_type?.toLowerCase() || '—'}
                </div>
                <div className="px-4 py-3.5 text-sm text-[#717171] leading-relaxed flex items-center">
                  {request.purpose || '—'}
                </div>
                <div className="px-4 py-3.5 flex items-center">
                  <StatusBadge status={request.status} />
                </div>
                <div className="px-4 py-3.5 text-sm text-[#717171] whitespace-nowrap flex items-center">
                  {formatDate(request.created_at)}
                </div>
                <div className="px-4 py-3.5 flex items-center">
                  {request.status === 'APPROVED' ? (
                    <button
                      onClick={() => handleRevokeClick(request.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-red-200 text-red-600 bg-white hover:bg-red-50 rounded-lg transition-colors"
                    >
                      {t('dataProductAccessHistory.revoke')}
                    </button>
                  ) : (
                    <span className="text-[#717171] text-sm">—</span>
                  )}
                </div>
              </motion.div>
            )
          )}
        </div>
      </div>

      {/* Revoke confirmation dialog */}
      <Transition show={showRevokeConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-[10000] overflow-y-auto"
          onClose={() => setShowRevokeConfirmation(false)}
        >
          <div className="min-h-screen px-4 flex items-center justify-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Dialog.Overlay className="fixed inset-0 bg-black/30" />
            </Transition.Child>

            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <div className="relative z-10 bg-white rounded-xl shadow-xl w-full max-w-md p-6">
                <div className="flex items-start gap-4 mb-5">
                  <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5 text-red-500" />
                  </div>
                  <div>
                    <Dialog.Title
                      as="h3"
                      className="text-base font-semibold text-[#0b0b0b] mb-1"
                    >
                      {t('dataProductAccessHistory.revokeConfirmation.title')}
                    </Dialog.Title>
                    <p className="text-sm text-[#717171]">
                      {t('dataProductAccessHistory.revokeConfirmation.message')}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setShowRevokeConfirmation(false)}
                    className="px-4 py-2 text-sm font-medium text-[#0b0b0b] bg-white border border-[#ebe6e8] rounded-lg hover:bg-[#f5f3f4] transition-colors"
                  >
                    {t(
                      'dataProductAccessHistory.revokeConfirmation.cancelButton'
                    )}
                  </button>
                  <button
                    onClick={confirmRevoke}
                    disabled={revoking}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {revoking && (
                      <span className="w-3.5 h-3.5 border border-white border-t-transparent rounded-full animate-spin" />
                    )}
                    {t(
                      'dataProductAccessHistory.revokeConfirmation.confirmButton'
                    )}
                  </button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </>
  );
}
