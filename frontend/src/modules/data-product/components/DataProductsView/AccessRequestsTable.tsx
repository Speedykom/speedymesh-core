import {
  dataProductApi,
  useGetDataProductQuery,
  useGetDataProductRequestsQuery,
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
import { useDispatch } from 'react-redux';
import { useState } from 'react';
import { motion } from 'framer-motion';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { Avatar } from '@/common/components/ui/Avatar';
import {
  RequestDetailModal,
  ViewDetailsButton,
} from '@/modules/access-request/components/RequestDetailModal';
import { IncomingAccessRequest } from '@/modules/access-request/interface';
import { useDecideAccessRequestMutation } from '@/modules/access-request/access-request';

interface DataProductRequestInstance {
  id: string;
  user: {
    username?: string;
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

  const { data, isLoading, error, refetch } = useGetDataProductRequestsQuery(
    { dp_id: router.query.id },
    { skip: !router.query.id, refetchOnMountOrArgChange: true }
  );
  const [decideRequest] = useDecideAccessRequestMutation();
  const dispatch = useDispatch();
  const [decisionResult, setDecisionResult] = useState<
    'APPROVED' | 'DENIED' | null
  >(null);
  const { data: dataProduct, isLoading: isDataProductLoading } =
    useGetDataProductQuery(String(router.query.id ?? ''), {
      skip: !router.query.id,
    });
  const [selectedRequest, setSelectedRequest] =
    useState<IncomingAccessRequest | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Requests are decided in the same review modal as /access-requests, so the
  // owner can always tell the requester why. This list only holds pending ones.
  const openReview = (e: DataProductRequestInstance) => {
    setModalError(null);
    setSelectedRequest({
      id: e.id,
      user: {
        username: e.user?.username ?? '',
        first_name: e.user?.first_name ?? '',
        last_name: e.user?.last_name ?? '',
        team: e.requester_team_name || e.user?.team || '',
      },
      data_product: dataProduct?.name ?? '',
      data_product_id: String(router.query.id ?? ''),
      purpose: e.purpose ?? '',
      status: 'PENDING',
      access_scope: e.visibility === 'TEAM' ? 'TEAM' : 'SINGLE_USER',
      created_at: e.created_at ?? '',
    });
  };

  const handleRequestDecision = async (
    requestId: string,
    decision: 'APPROVED' | 'DENIED',
    notes: string
  ) => {
    if (isUpdating) return;
    setIsUpdating(true);
    setModalError(null);
    try {
      await decideRequest({
        request_id: requestId,
        request_decision: decision,
        response_notes: notes,
      }).unwrap();
      // An approval adds the requester to this product's "Users with access".
      dispatch(
        dataProductApi.util.invalidateTags([
          { type: 'DataProduct', id: String(router.query.id) },
        ])
      );
      await refetch();
      setSelectedRequest(null);
      setDecisionResult(decision);
    } catch {
      setModalError(t('dataProductsGovernance.updateError'));
    } finally {
      setIsUpdating(false);
    }
  };

  const hasRequests = !isLoading && !error && !!data?.access_requests?.length;

  return (
    <>
      {hasRequests && (
        <div className="rounded-lg border border-gray-200 overflow-hidden">
          <Table>
            <TableHead>
              <TableRow className="bg-gray-50">
                <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.usersNameFeature')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.teamName')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.purpose')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
                  {t('dataProductsGovernance.type')}
                </TableHeaderCell>
                <TableHeaderCell className="text-xs font-semibold text-muted uppercase tracking-wide py-3 px-4">
                  {t('dataProductAccessHistory.date')}
                </TableHeaderCell>
                <TableHeaderCell className="py-3 px-4" />
              </TableRow>
            </TableHead>
            <TableBody>
              {data.access_requests.map(
                (e: DataProductRequestInstance, k: number) => {
                  return (
                    <motion.tr
                      key={e.id ?? k}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: k * 0.05 }}
                      className="border-t border-gray-200 hover:bg-gray-50 transition-colors duration-150"
                    >
                      <TableCell className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <Avatar
                            firstName={e.user?.first_name}
                            lastName={e.user?.last_name}
                            size="xs"
                          />
                          <span className="text-sm font-medium text-ink">
                            {e.user?.first_name} {e.user?.last_name}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-sm text-muted">
                        {e.requester_team_name || e.user?.team || '—'}
                      </TableCell>
                      <TableCell className="py-3 px-4 max-w-[260px]">
                        <p className="text-sm text-muted whitespace-normal break-words leading-relaxed">
                          {e.purpose || '—'}
                        </p>
                      </TableCell>
                      <TableCell className="py-3 px-4">
                        <VisibilityBadge visibility={e.visibility} />
                      </TableCell>
                      <TableCell className="py-3 px-4 text-sm text-muted whitespace-nowrap">
                        {formatDate(e.created_at)}
                      </TableCell>
                      <TableCell className="py-3 px-4">
                        <ViewDetailsButton
                          size="sm"
                          label={t('accessRequestList.review')}
                          // The popup names the product; wait for it.
                          disabled={!dataProduct}
                          loading={isDataProductLoading}
                          onClick={() => openReview(e)}
                        />
                      </TableCell>
                    </motion.tr>
                  );
                }
              )}
            </TableBody>
          </Table>
        </div>
      )}
      <RequestDetailModal
        request={selectedRequest}
        onClose={() => {
          setSelectedRequest(null);
          setModalError(null);
        }}
        onDecide={handleRequestDecision}
        isDeciding={isUpdating}
        error={modalError}
        onDismissError={() => setModalError(null)}
      />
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
