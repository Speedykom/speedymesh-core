import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import type { Column } from '@/common/components/ui/EntityTable';
import { Status } from '@/common/components/ui/Status';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  dateLocale as toDateLocale,
  formatDateTime,
  formatRelativeTime,
} from '@/common/utils/datetime';
import { useCurrentUserId } from '../hooks';
import { canReviewSubmission, isOwnForward, isOwnSubmission } from '../roles';
import {
  useApprovalHistoryQuery,
  useDecideApprovalMutation,
  useLazyPendingApprovalsQuery,
} from '../dataspace-approvals';
import type {
  ApprovalDecision,
  DecideApprovalRequest,
  PendingApprovalItem,
} from '../interface';
import {
  isStillQueued,
  useBackendReason,
  useReviewDecision,
  useStaleNotice,
} from '../review-decision';
import { HistoryStatus, useReviewTabsState } from '../review-history';
import { ReviewTabs } from '../components/ReviewTabs';
import { PublicationApprovalModal } from '../components/PublicationApprovalModal';
import { RejectPublicationModal } from '../components/RejectPublicationModal';
import { ReviewDecisionError } from '../components/ReviewDecisionError';
import { ReviewerLabel } from '../components/ReviewerLabel';

// The organization review (pending-approvals/history/), in the tenants the
// signed-in dataspace_manager belongs to. It opens on "Waiting for review", what
// they can decide; "History" lists what the organization decided, with the
// team decision before it, search and the status filter. Search, the filter
// and the pages are the backend's, so the counts hold across pages.

interface Notice {
  variant: 'success' | 'danger' | 'warning';
  title: string;
  message: string;
}

export default function ApprovalsView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const currentUserId = useCurrentUserId();
  const tabs = useReviewTabsState('organization');
  const waitingQuery = useApprovalHistoryQuery(tabs.waiting.args);
  const historyQuery = useApprovalHistoryQuery(tabs.history.args, {
    skip: tabs.tab !== 'history',
  });
  const publications =
    (tabs.tab === 'waiting' ? waitingQuery : historyQuery).currentData?.items ??
    [];
  const [decideApproval] = useDecideApprovalMutation();
  // The whole queue, not the page on screen: a retry checks the publication
  // is still waiting wherever it sits in the list.
  const [reloadQueue] = useLazyPendingApprovalsQuery();
  const decision = useReviewDecision((request: DecideApprovalRequest) =>
    decideApproval(request).unwrap()
  );
  const staleNotice = useStaleNotice();
  const reason = useBackendReason();

  const [viewing, setViewing] = useState<PendingApprovalItem | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isCheckingQueue, setIsCheckingQueue] = useState(false);

  // Only what is waiting for organization review can be decided, and the
  // organization reviewer is neither the drafter nor the team reviewer of
  // this revision (ADR §4), compared by user ID.
  const canDecide = (row: PendingApprovalItem | null) =>
    row?.status === 'pending_approval' &&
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
    const queued = await isStillQueued(() => reloadQueue(), request.id);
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
      widthClass: 'w-[15%]',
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
      widthClass: 'w-[10%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.dataspaceId}</span>
      ),
    },
    {
      key: 'draftedBy',
      header: t('dataspace.approvals.table.draftedBy'),
      widthClass: 'w-[12%]',
      render: (row) => (
        <div className="text-[13px] text-gray-700 min-w-0">
          <ReviewerLabel
            userId={row.submittedById}
            name={row.submittedByName}
            currentUserId={currentUserId}
          />
          {row.status === 'pending_approval' &&
            isOwnSubmission(row, currentUserId) && (
              <span className="block text-[11.5px] text-gray-400">
                {t('dataspace.approvals.ownDraftNote')}
              </span>
            )}
        </div>
      ),
    },
    {
      key: 'teamReview',
      header: t('dataspace.approvals.table.teamReview'),
      widthClass: 'w-[15%]',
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
                name={row.teamDecision.decidedByName}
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
      key: 'status',
      header: t('dataspace.approvals.table.status'),
      widthClass: 'w-[13%]',
      render: (row) => (
        <HistoryStatus stage="organization" status={row.status} />
      ),
    },
    {
      key: 'policy',
      header: t('dataspace.approvals.table.policyTemplate'),
      widthClass: 'w-[11%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">
          {row.policyTemplateRef || t('dataspace.review.customPolicy')}
        </span>
      ),
    },
    {
      key: 'submitted',
      header: t('dataspace.approvals.table.submitted'),
      widthClass: 'w-[12%]',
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
      widthClass: 'w-[12%]',
      mobileHideLabel: true,
      // Approve and reject live in the modal's footer.
      render: (row) => {
        const canReview = canDecide(row);
        return (
          <div className="flex flex-col items-start gap-1">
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
            {row.status === 'pending_approval' &&
              isOwnForward(row, currentUserId) && (
                <span className="text-[11.5px] text-gray-400">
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

      <ReviewTabs<PendingApprovalItem>
        stage="organization"
        state={tabs}
        waitingQuery={waitingQuery}
        historyQuery={historyQuery}
        columns={columns}
        rowKey={(row) => String(row.id)}
        searchPlaceholder={t('dataspace.approvals.searchPlaceholder')}
      />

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
