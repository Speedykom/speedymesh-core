import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, Inbox } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { Status } from '@/common/components/ui/Status';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { formatDateTime, formatRelativeTime } from '@/common/utils/datetime';
import { useCurrentUserId } from '../hooks';
import { canReviewSubmission, isOwnForward } from '../roles';
import {
  useDecideApprovalMutation,
  usePendingApprovalsQuery,
} from '../dataspace-approvals';
import type {
  ApprovalDecision,
  DecideApprovalRequest,
  PendingApprovalItem,
} from '../interface';
import {
  QueueLoadError,
  isStillQueued,
  useBackendReason,
  useReviewDecision,
  useStaleNotice,
} from '../review-decision';
import { PublicationApprovalModal } from '../components/PublicationApprovalModal';
import { RejectPublicationModal } from '../components/RejectPublicationModal';
import { ReviewDecisionError } from '../components/ReviewDecisionError';
import { ReviewerLabel } from '../components/ReviewerLabel';

// The publications waiting for the organization reviewer
// (pending-approvals/): pending_approval only, in the tenants the signed-in
// dataspace_manager belongs to. A decided publication leaves the queue;
// there is no history endpoint yet, so there is nothing to filter by.

interface Notice {
  variant: 'success' | 'danger' | 'warning';
  title: string;
  message: string;
}

export default function ApprovalsView() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const currentUserId = useCurrentUserId();
  const {
    data: publications = [],
    isLoading,
    isError,
    error: loadError,
    isFetching,
    refetch,
  } = usePendingApprovalsQuery();
  const [decideApproval] = useDecideApprovalMutation();
  const decision = useReviewDecision((request: DecideApprovalRequest) =>
    decideApproval(request).unwrap()
  );
  const staleNotice = useStaleNotice();
  const reason = useBackendReason();

  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<PendingApprovalItem | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isCheckingQueue, setIsCheckingQueue] = useState(false);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return publications;
    return publications.filter(
      (p) =>
        p.dataProductName.toLowerCase().includes(query) ||
        p.dataspaceId.toLowerCase().includes(query) ||
        p.policyTemplateRef.toLowerCase().includes(query)
    );
  }, [publications, search]);

  // The organization reviewer is neither the drafter nor the team reviewer
  // of this revision (ADR §4), compared by user ID. The row doesn't carry the
  // drafter yet (SPEED-1285), so only the backend can refuse them (403).
  const canDecide = (row: PendingApprovalItem | null) =>
    canReviewSubmission(row, currentUserId);

  const closeAll = () => {
    setViewing(null);
    setIsRejecting(false);
    decision.reset();
  };

  const successNotice = (recorded: ApprovalDecision, name: string): Notice =>
    recorded === 'approved'
      ? {
          variant: 'success',
          title: t('dataspace.approvals.successApproved.title'),
          message: t('dataspace.approvals.successApproved.message', { name }),
        }
      : {
          variant: 'danger',
          title: t('dataspace.approvals.successRejected.title'),
          message: t('dataspace.approvals.successRejected.message', { name }),
        };

  const sendDecision = async (request: DecideApprovalRequest) => {
    const target = publications.find((p) => p.id === request.id) ?? viewing;
    if (!target || !canDecide(target)) return;
    const outcome = await decision.submit(request);
    if (outcome.status === 'recorded') {
      closeAll();
      setNotice(successNotice(request.decision, target.dataProductName));
    } else if (outcome.status === 'stale') {
      closeAll();
      setNotice({ variant: 'warning', ...staleNotice(outcome.error) });
    }
  };

  // Reloads the queue before sending again: a 5xx may have recorded the
  // decision before failing, and sending it twice would answer "no longer
  // pending" instead of the success the reviewer is waiting for.
  const retry = async () => {
    const request = decision.lastRequest;
    if (!request) return;
    setIsCheckingQueue(true);
    const queued = await isStillQueued(refetch, request.id);
    setIsCheckingQueue(false);
    if (queued === false) {
      closeAll();
      setNotice({
        variant: 'warning',
        title: t('dataspace.review.errors.goneTitle'),
        message: t('dataspace.review.errors.maybeRecordedMessage'),
      });
      return;
    }
    void sendDecision(request);
  };

  const errorNode = decision.error && (
    <ReviewDecisionError
      error={decision.error}
      inlineFields={isRejecting ? ['reason'] : []}
      onRetry={() => void retry()}
      isRetrying={decision.isSending || isCheckingQueue}
    />
  );

  // The backend's message for the reason field, in the reader's language.
  const reasonFieldError = decision.error?.fieldErrors.reason
    ? reason(
        decision.error.fieldErrors.reason,
        'dataspace.review.reasons.reasonRequired'
      )
    : undefined;

  const columns: Column<PendingApprovalItem>[] = [
    {
      key: 'name',
      header: t('dataspace.approvals.table.publication'),
      widthClass: 'w-[24%]',
      mobilePrimary: true,
      render: (row) => (
        <p className="text-[13.5px] font-medium text-gray-800 truncate">
          {row.dataProductName}
        </p>
      ),
    },
    {
      key: 'dataspace',
      header: t('dataspace.approvals.table.dataspace'),
      widthClass: 'w-[14%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.dataspaceId}</span>
      ),
    },
    {
      key: 'teamReview',
      header: t('dataspace.approvals.table.teamReview'),
      widthClass: 'w-[20%]',
      render: (row) =>
        row.teamDecision ? (
          <div className="text-[13px] text-gray-700 min-w-0 space-y-1">
            <Status
              status="approved"
              label={t('dataspace.approvals.teamReview.approved')}
            />
            <span className="block text-[11.5px] text-gray-500">
              <ReviewerLabel
                userId={row.teamDecision.decidedById}
                currentUserId={currentUserId}
              />{' '}
              · {formatRelativeTime(row.teamDecision.decidedAt, dateLocale)}
            </span>
          </div>
        ) : (
          <div className="space-y-1">
            <Status
              status="unknown"
              label={t('dataspace.approvals.teamReview.skipped')}
            />
            <span className="block text-[11.5px] text-gray-500">
              {t('dataspace.approvals.teamReview.onlyReview')}
            </span>
          </div>
        ),
    },
    {
      key: 'policy',
      header: t('dataspace.approvals.table.policyTemplate'),
      widthClass: 'w-[14%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">
          {row.policyTemplateRef || t('dataspace.review.customPolicy')}
        </span>
      ),
    },
    {
      key: 'submitted',
      header: t('dataspace.approvals.table.submitted'),
      widthClass: 'w-[14%]',
      render: (row) => (
        <div className="text-[13px] text-gray-700">
          {formatDateTime(row.submittedAt, dateLocale)}
          <span className="block text-[11.5px] text-gray-400">
            {formatRelativeTime(row.submittedAt, dateLocale)}
          </span>
        </div>
      ),
    },
    {
      key: 'actions',
      header: t('dataspace.approvals.table.actions'),
      widthClass: 'w-[14%]',
      mobileHideLabel: true,
      // Approve and reject live in the modal's footer.
      render: (row) => {
        const canReview = canDecide(row);
        return (
          <div className="flex flex-col items-end gap-1">
            <Button
              variant={canReview ? 'primary' : 'neutral'}
              size="sm"
              icon={canReview ? undefined : Eye}
              iconPlacement="start"
              onClick={() => {
                decision.reset();
                setViewing(row);
              }}
            >
              {canReview
                ? t('dataspace.approvals.actions.review')
                : t('dataspace.approvals.actions.view')}
            </Button>
            {isOwnForward(row, currentUserId) && (
              <span className="text-[11.5px] text-gray-400 whitespace-nowrap">
                {t('dataspace.approvals.ownTeamDecisionNote')}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.approvals.heading')}
        subtitle={t('dataspace.approvals.subtitle')}
        className="mb-0"
      />

      {isError ? (
        <QueueLoadError
          error={loadError}
          onRetry={() => void refetch()}
          isRetrying={isFetching}
        />
      ) : (
        <>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('dataspace.approvals.searchPlaceholder')}
          />

          <EntityTable<PendingApprovalItem>
            columns={columns}
            rows={filtered}
            rowKey={(row) => String(row.id)}
            minWidthClass="min-w-[960px]"
            isLoading={isLoading}
            loadingState={<PageLoader />}
            emptyState={
              publications.length === 0 ? (
                <EmptyState
                  icon={Inbox}
                  title={t('dataspace.approvals.emptyState.title')}
                  description={t('dataspace.approvals.emptyState.description')}
                />
              ) : (
                <EmptyState
                  icon={Inbox}
                  title={t('dataspace.review.noSearchResults.title')}
                  description={t(
                    'dataspace.review.noSearchResults.description'
                  )}
                />
              )
            }
          />
        </>
      )}

      <PublicationApprovalModal
        publication={viewing}
        isOpen={!!viewing && !isRejecting}
        currentUserId={currentUserId}
        canDecide={canDecide(viewing)}
        onClose={closeAll}
        onApprove={() => {
          if (viewing) {
            void sendDecision({
              id: viewing.id,
              decision: 'approved',
              revision: viewing.revision,
            });
          }
        }}
        isApproving={decision.isSending && !isRejecting}
        onRejectClick={() => {
          decision.reset();
          setIsRejecting(true);
        }}
        error={isRejecting ? null : errorNode}
      />

      {viewing && isRejecting && (
        <RejectPublicationModal
          publication={viewing}
          onClose={() => {
            decision.reset();
            setIsRejecting(false);
          }}
          onSubmit={(rejectReason) =>
            sendDecision({
              id: viewing.id,
              decision: 'rejected',
              reason: rejectReason,
              revision: viewing.revision,
            })
          }
          reasonError={reasonFieldError}
          error={errorNode}
        />
      )}

      {notice && (
        <ConfirmationModal
          variant={notice.variant}
          solidIcon
          title={notice.title}
          message={notice.message}
          confirmLabel={t('dataspace.approvals.closeButton')}
          onClose={() => setNotice(null)}
        />
      )}
    </div>
  );
}
