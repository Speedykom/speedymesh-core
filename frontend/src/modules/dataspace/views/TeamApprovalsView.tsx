import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, Inbox } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { formatDateTime, formatRelativeTime } from '@/common/utils/datetime';
import { useCurrentUserId } from '../hooks';
import { canReviewSubmission, isOwnSubmission } from '../roles';
import {
  useDecideTeamReviewMutation,
  useTeamReviewsQuery,
} from '../dataspace-approvals';
import type {
  DecideTeamReviewRequest,
  TeamReviewDecision,
  TeamReviewItem,
} from '../interface';
import {
  QueueLoadError,
  isStillQueued,
  useBackendReason,
  useReviewDecision,
  useStaleNotice,
} from '../review-decision';
import { TeamPublicationReviewModal } from '../components/TeamPublicationReviewModal';
import { RejectPublicationModal } from '../components/RejectPublicationModal';
import { RequestChangesModal } from '../components/RequestChangesModal';
import { ReviewDecisionError } from '../components/ReviewDecisionError';
import { ReviewerLabel } from '../components/ReviewerLabel';

// The publications waiting for the signed-in team admin's review
// (team-reviews/): pending_team_review only, scoped by the backend to the
// teams they are the recorded admin of. A decided publication leaves the
// queue; there is no history endpoint yet, so there is nothing to filter by.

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
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const currentUserId = useCurrentUserId();
  const {
    data: publications = [],
    isLoading,
    isError,
    error: loadError,
    isFetching,
    refetch,
  } = useTeamReviewsQuery();
  const [decideTeamReview] = useDecideTeamReviewMutation();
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

  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<TeamReviewItem | null>(null);
  const [reasonStep, setReasonStep] = useState<ReasonStep | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isCheckingQueue, setIsCheckingQueue] = useState(false);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return publications;
    return publications.filter(
      (p) =>
        p.dataProductName.toLowerCase().includes(query) ||
        p.dataspaceId.toLowerCase().includes(query) ||
        p.description.toLowerCase().includes(query)
    );
  }, [publications, search]);

  // The drafter can't review their own publication (ADR §4), compared by
  // user ID. The backend refuses it too (403); this keeps the controls honest.
  const canDecide = (row: TeamReviewItem | null) =>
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
      widthClass: 'w-[30%]',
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
      widthClass: 'w-[15%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.dataspaceId}</span>
      ),
    },
    {
      key: 'revision',
      header: t('dataspace.teamApprovals.table.revision'),
      widthClass: 'w-[9%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.revision}</span>
      ),
    },
    {
      key: 'draftedBy',
      header: t('dataspace.teamApprovals.table.draftedBy'),
      widthClass: 'w-[16%]',
      render: (row) => (
        <div className="text-[13px] text-gray-700 min-w-0">
          <ReviewerLabel
            userId={row.submittedById}
            currentUserId={currentUserId}
          />
          {isOwnSubmission(row, currentUserId) && (
            <span className="block text-[11.5px] text-gray-400">
              {t('dataspace.teamApprovals.ownDraftNote')}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'submitted',
      header: t('dataspace.teamApprovals.table.submitted'),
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
      header: t('dataspace.teamApprovals.table.actions'),
      widthClass: 'w-[16%]',
      mobileHideLabel: true,
      // Approve, request changes and reject live in the review modal's footer.
      render: (row) => {
        const canReview = canDecide(row);
        return (
          <div className="flex items-center justify-end gap-2 flex-nowrap whitespace-nowrap">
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
            placeholder={t('dataspace.teamApprovals.searchPlaceholder')}
          />

          <EntityTable<TeamReviewItem>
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
                  title={t('dataspace.teamApprovals.emptyState.title')}
                  description={t(
                    'dataspace.teamApprovals.emptyState.description'
                  )}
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
