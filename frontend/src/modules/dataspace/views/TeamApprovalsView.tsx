import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import type { Column } from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  dateLocale as toDateLocale,
  formatDateTime,
  formatRelativeTime,
} from '@/common/utils/datetime';
import { useCurrentUserId } from '../hooks';
import { canReviewSubmission, isOwnSubmission } from '../roles';
import {
  useDecideTeamReviewMutation,
  useLazyTeamReviewsQuery,
  useTeamReviewHistoryQuery,
} from '../dataspace-approvals';
import type {
  DecideTeamReviewRequest,
  TeamReviewDecision,
  TeamReviewItem,
} from '../interface';
import {
  isStillQueued,
  useBackendReason,
  useReviewDecision,
  useStaleNotice,
} from '../review-decision';
import { HistoryStatus, useReviewTabsState } from '../review-history';
import { ReviewTabs } from '../components/ReviewTabs';
import { TeamPublicationReviewModal } from '../components/TeamPublicationReviewModal';
import { RejectPublicationModal } from '../components/RejectPublicationModal';
import { RequestChangesModal } from '../components/RequestChangesModal';
import { ReviewDecisionError } from '../components/ReviewDecisionError';
import { ReviewerLabel } from '../components/ReviewerLabel';

// The signed-in team admin's team review (team-reviews/history/), scoped by
// the backend to the teams they are the recorded admin of. It opens on
// "Waiting for review", what they can decide; "History" lists what the team
// decided and what became of it since, with search and the status filter.
// Search, the filter and the pages are the backend's, so the counts hold
// across pages.

// The second step a reject or a request for changes opens, carrying the
// comment typed in the review modal.
interface ReasonStep {
  decision: Exclude<TeamReviewDecision, 'approved'>;
  comment: string;
}

interface Notice {
  variant: 'success' | 'danger' | 'warning';
  title: string;
  message: string;
}

export default function TeamApprovalsView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const currentUserId = useCurrentUserId();
  const tabs = useReviewTabsState('team');
  const waitingQuery = useTeamReviewHistoryQuery(tabs.waiting.args);
  const historyQuery = useTeamReviewHistoryQuery(tabs.history.args, {
    skip: tabs.tab !== 'history',
  });
  const publications =
    (tabs.tab === 'waiting' ? waitingQuery : historyQuery).currentData?.items ??
    [];
  const [decideTeamReview] = useDecideTeamReviewMutation();
  // The whole queue, not the page on screen: a retry checks the publication
  // is still waiting wherever it sits in the list.
  const [reloadQueue] = useLazyTeamReviewsQuery();
  const decision = useReviewDecision((request: DecideTeamReviewRequest) =>
    decideTeamReview(request).unwrap()
  );
  const staleNotice = useStaleNotice();
  const reason = useBackendReason();

  const successNotice = (
    recorded: TeamReviewDecision,
    name: string
  ): Notice => {
    switch (recorded) {
      case 'approved':
        return {
          variant: 'success',
          title: t('dataspace.teamApprovals.successApproved.title'),
          message: t('dataspace.teamApprovals.successApproved.message', {
            name,
          }),
        };
      case 'changes_requested':
        return {
          variant: 'warning',
          title: t('dataspace.teamApprovals.successChangesRequested.title'),
          message: t(
            'dataspace.teamApprovals.successChangesRequested.message',
            { name }
          ),
        };
      case 'rejected':
        return {
          variant: 'danger',
          title: t('dataspace.teamApprovals.successRejected.title'),
          message: t('dataspace.teamApprovals.successRejected.message', {
            name,
          }),
        };
    }
  };

  const [viewing, setViewing] = useState<TeamReviewItem | null>(null);
  const [reasonStep, setReasonStep] = useState<ReasonStep | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isCheckingQueue, setIsCheckingQueue] = useState(false);

  // Only what is waiting for team review can be decided, and the drafter
  // can't review their own publication (ADR §4), compared by user ID. The
  // backend refuses both too; this keeps the controls honest.
  const canDecide = (row: TeamReviewItem | null) =>
    row?.status === 'pending_team_review' &&
    canReviewSubmission(row, currentUserId);

  const closeAll = () => {
    setViewing(null);
    setReasonStep(null);
    decision.reset();
  };

  const sendDecision = async (request: DecideTeamReviewRequest) => {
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

  // The backend's message for the reason field, in the reader's language.
  const reasonFieldError = decision.error?.fieldErrors.reason
    ? reason(
        decision.error.fieldErrors.reason,
        'dataspace.review.reasons.reasonRequired'
      )
    : undefined;

  const closeReasonStep = () => {
    decision.reset();
    setReasonStep(null);
  };

  const errorNode = decision.error && (
    <ReviewDecisionError
      error={decision.error}
      inlineFields={reasonStep ? ['reason'] : []}
      onRetry={() => void retry()}
      isRetrying={decision.isSending || isCheckingQueue}
    />
  );

  const columns: Column<TeamReviewItem>[] = [
    {
      key: 'name',
      header: t('dataspace.teamApprovals.table.publication'),
      widthClass: 'w-[24%]',
      mobilePrimary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium text-gray-800 truncate">
            {row.dataProductName}
          </p>
          {row.description && (
            <p className="text-[12px] text-gray-500 truncate">
              {row.description}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'dataspace',
      header: t('dataspace.teamApprovals.table.dataspace'),
      widthClass: 'w-[11%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.dataspaceId}</span>
      ),
    },
    {
      key: 'revision',
      header: t('dataspace.teamApprovals.table.revision'),
      widthClass: 'w-[7%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.revision}</span>
      ),
    },
    {
      key: 'draftedBy',
      header: t('dataspace.teamApprovals.table.draftedBy'),
      widthClass: 'w-[15%]',
      render: (row) => (
        <div className="text-[13px] text-gray-700 min-w-0">
          <ReviewerLabel
            userId={row.submittedById}
            name={row.submittedByName}
            currentUserId={currentUserId}
          />
          {row.status === 'pending_team_review' &&
            isOwnSubmission(row, currentUserId) && (
              <span className="block text-[11.5px] text-gray-400">
                {t('dataspace.teamApprovals.ownDraftNote')}
              </span>
            )}
        </div>
      ),
    },
    {
      key: 'status',
      header: t('dataspace.teamApprovals.table.status'),
      widthClass: 'w-[15%]',
      render: (row) => <HistoryStatus stage="team" status={row.status} />,
    },
    {
      key: 'submitted',
      header: t('dataspace.teamApprovals.table.submitted'),
      widthClass: 'w-[16%]',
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
      header: t('dataspace.teamApprovals.table.actions'),
      widthClass: 'w-[12%]',
      mobileHideLabel: true,
      // Approve, request changes and reject live in the review modal's footer.
      render: (row) => {
        const canReview = canDecide(row);
        return (
          <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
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
                ? t('dataspace.teamApprovals.actions.review')
                : t('dataspace.teamApprovals.actions.view')}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.teamApprovals.heading')}
        subtitle={t('dataspace.teamApprovals.subtitle')}
        className="mb-0"
      />

      <ReviewTabs<TeamReviewItem>
        stage="team"
        state={tabs}
        waitingQuery={waitingQuery}
        historyQuery={historyQuery}
        columns={columns}
        rowKey={(row) => String(row.id)}
        searchPlaceholder={t('dataspace.teamApprovals.searchPlaceholder')}
      />

      <TeamPublicationReviewModal
        publication={viewing}
        // Hidden (not unmounted) while the reason step is up front, so a
        // cancel there comes back to the comment the reviewer already typed.
        isOpen={!!viewing && !reasonStep}
        currentUserId={currentUserId}
        canDecide={canDecide(viewing)}
        isOwnDraft={isOwnSubmission(viewing, currentUserId)}
        onClose={closeAll}
        onApprove={({ comment }) => {
          if (viewing) {
            void sendDecision({
              id: viewing.id,
              decision: 'approved',
              comment,
              revision: viewing.revision,
            });
          }
        }}
        isApproving={decision.isSending && !reasonStep}
        onRejectClick={({ comment }) => {
          decision.reset();
          setReasonStep({ decision: 'rejected', comment });
        }}
        onRequestChangesClick={({ comment }) => {
          decision.reset();
          setReasonStep({ decision: 'changes_requested', comment });
        }}
        error={reasonStep ? null : errorNode}
      />

      {viewing && reasonStep?.decision === 'rejected' && (
        <RejectPublicationModal
          publication={viewing}
          onClose={closeReasonStep}
          onSubmit={(reason) =>
            sendDecision({
              id: viewing.id,
              decision: 'rejected',
              reason,
              comment: reasonStep.comment,
              revision: viewing.revision,
            })
          }
          reasonError={reasonFieldError}
          error={errorNode}
        />
      )}

      {viewing && reasonStep?.decision === 'changes_requested' && (
        <RequestChangesModal
          publication={viewing}
          onClose={closeReasonStep}
          onSubmit={(reason) =>
            sendDecision({
              id: viewing.id,
              decision: 'changes_requested',
              reason,
              comment: reasonStep.comment,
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
          confirmLabel={t('dataspace.teamApprovals.closeButton')}
          onClose={() => setNotice(null)}
        />
      )}
    </div>
  );
}
