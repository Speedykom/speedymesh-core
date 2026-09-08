import {
  useGetDataProductRequestsQuery,
  useUpdateAccessRequestMutation,
} from '@/modules/data-product/data-product';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@tremor/react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { toast } from 'react-toastify';
import { Check, X } from 'lucide-react';
import { motion } from 'framer-motion';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { Avatar } from '@/common/components/ui/Avatar';

interface DataProductRequestInstance {
  id: string;
  user: {
    first_name: string;
    last_name: string;
    team?: string | null;
  };
  purpose?: string;
  visibility: string;
  created_at?: string;
  requester_team_name?: string;
}

const VISIBILITY_STYLES: Record<string, string> = {
  public: 'bg-green-50 text-green-700 border border-green-200',
  private: 'bg-red-50 text-red-700 border border-red-200',
  teamonly: 'bg-blue-50 text-blue-700 border border-blue-200',
};

function VisibilityBadge({ visibility }: { visibility: string }) {
  const key = visibility?.toLowerCase() ?? '';
  const className =
    VISIBILITY_STYLES[key] ?? 'bg-gray-50 text-gray-600 border border-gray-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${className}`}
    >
      {visibility || '—'}
    </span>
  );
}

function formatDate(dateStr?: string) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AccessRequestsTable() {
  const { t } = useTranslation();
  const router = useRouter();
  const [isUpdating, setIsUpdating] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useGetDataProductRequestsQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id, refetchOnMountOrArgChange: true }
  );
  const [updateRequest] = useUpdateAccessRequestMutation();
  const [decisionResult, setDecisionResult] = useState<
    'APPROVED' | 'DENIED' | null
  >(null);

  const handleRequestDecision = async (
    requestId: string,
    decision: 'APPROVED' | 'DENIED'
  ) => {
    if (isUpdating) return;
    setIsUpdating(true);
    setLoadingId(requestId);
    try {
      await updateRequest({
        request_id: requestId,
        request_decision: decision,
        user_language: localStorage.getItem('language') || 'EN',
      }).unwrap();
      await refetch();
      setDecisionResult(decision);
    } catch {
      toast.error(t('dataProductsGovernance.updateError'));
    } finally {
      setIsUpdating(false);
      setLoadingId(null);
    }
  };

  const hasRequests = !isLoading && !error && !!data?.access_requests?.length;

  return (
    <>
      {hasRequests && (
        <div className="rounded-lg border border-[#e5e7eb] overflow-hidden">
          <Table>
            <TableHead>
              <TableRow className="bg-[#f9fafb]">
                <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.usersNameFeature')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.teamName')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.purpose')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.type')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-[#717171] uppercase tracking-wide py-3 px-4">
                  {t('dataProductAccessHistory.date')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 px-4" />
              </TableRow>
            </TableHead>
            <TableBody>
              {data.access_requests.map(
                (e: DataProductRequestInstance, k: number) => {
                  const isThisLoading = loadingId === e.id;
                  return (
                    <motion.tr
                      key={e.id ?? k}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: k * 0.05 }}
                      className="border-t border-[#e5e7eb] hover:bg-[#f9fafb] transition-colors duration-150"
                    >
                      <TableCell className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <Avatar
                            firstName={e.user?.first_name}
                            lastName={e.user?.last_name}
                            size="xs"
                          />
                          <span className="text-sm font-medium text-[#0b0b0b]">
                            {e.user?.first_name} {e.user?.last_name}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-sm text-[#717171]">
                        {e.requester_team_name || e.user?.team || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 max-w-[260px]">
                        <p className="text-sm text-[#717171] whitespace-normal break-words leading-relaxed">
                          {e.purpose || '—'}
                        </p>
                      </TableCell>
                      <TableCell className="py-3 px-4">
                        <VisibilityBadge visibility={e.visibility} />
                      </TableCell>
                      <TableCell className="py-3 px-4 text-sm text-[#717171] whitespace-nowrap">
                        {formatDate(e.created_at)}
                      </TableCell>
                      <TableCell className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              e.id && handleRequestDecision(e.id, 'APPROVED')
                            }
                            disabled={isUpdating}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-primary hover:bg-primary/90 text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isThisLoading ? (
                              <span className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            {t('dataProductsGovernance.approveBtn')}
                          </button>
                          <button
                            onClick={() =>
                              e.id && handleRequestDecision(e.id, 'DENIED')
                            }
                            disabled={isUpdating}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-red-200 text-red-600 bg-white hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isThisLoading ? (
                              <span className="w-3 h-3 border border-red-400 border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <X className="h-3.5 w-3.5" />
                            )}
                            {t('dataProductsGovernance.denyBtn')}
                          </button>
                        </div>
                      </TableCell>
                    </motion.tr>
                  );
                }
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {decisionResult && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(
            `dataProductsGovernance.${decisionResult.toLowerCase()}SuccessTitle`
          )}
          message={t(
            `dataProductsGovernance.${decisionResult.toLowerCase()}Success`
          )}
          confirmLabel={t('buttons.close')}
          onClose={() => setDecisionResult(null)}
        />
      )}
    </>
  );
}
