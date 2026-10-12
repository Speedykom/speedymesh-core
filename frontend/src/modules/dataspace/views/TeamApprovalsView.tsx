import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, Inbox } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { Status } from '@/common/components/ui/Status';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { formatDateTime, formatRelativeTime } from '@/common/utils/datetime';
import { reportGlobalError } from '@/common/utils/globalNotificationStore';
import { usePublications, useCurrentUserId } from '../hooks';
import { canReviewSubmission, isOwnSubmission } from '../roles';
import type { Publication, PublicationStatus } from '../interface';
import { TeamPublicationReviewModal } from '../components/TeamPublicationReviewModal';
import { RejectPublicationModal } from '../components/RejectPublicationModal';
import { RequestChangesModal } from '../components/RequestChangesModal';

// Team Approvals only ever moderates submissions still in play — later
// lifecycle states (DATASPACE_REFUSED, REVOKED) are the organization
// reviewer's concern, not the team reviewer's.
//
// NOTE: this is status-scoped only, not actually team-scoped yet —
// Publication has no team field, and usePublications() returns every
// mock row regardless of which team submitted it. Real team scoping is
// endpoint work that hasn't landed; don't read this screen as already
// restricting to "a team's own" submissions.
type ChipFilter =
  | 'ALL'
  | 'PENDING_TEAM_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED'
  | 'REJECTED';
const TEAM_APPROVAL_SCOPE: PublicationStatus[] = [
  'PENDING_TEAM_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
];

const STATUS_META: Record<PublicationStatus, string> = {
  PENDING_TEAM_REVIEW: 'pending',
  CHANGES_REQUESTED: 'deprecated',
  PENDING_APPROVAL: 'pending',
  APPROVED: 'approved',
  REJECTED: 'denied',
  DATASPACE_REFUSED: 'denied',
  REVOKED: 'revoked',
};

export default function TeamApprovalsView() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const currentUserId = useCurrentUserId();
  const { data, isLoading } = usePublications();

  const STATUS_LABEL: Record<PublicationStatus, string> = {
    PENDING_TEAM_REVIEW: t('dataspace.teamApprovals.status.awaitingReview'),
    CHANGES_REQUESTED: t('dataspace.teamApprovals.status.changesRequested'),
    PENDING_APPROVAL: t('dataspace.teamApprovals.status.awaitingReview'),
    APPROVED: t('dataspace.teamApprovals.status.approved'),
    REJECTED: t('dataspace.teamApprovals.status.rejected'),
    DATASPACE_REFUSED: t('dataspace.teamApprovals.status.refusedByDataspace'),
    REVOKED: t('dataspace.teamApprovals.status.revoked'),
  };

  const [publications, setPublications] = useState<Publication[]>([]);
  useEffect(() => {
    if (data)
      setPublications(
        // A team admin's own submission skips team review and goes
        // straight to the organization reviewer
        data.filter(
          (p) =>
            TEAM_APPROVAL_SCOPE.includes(p.status) &&
            !isOwnSubmission(p, currentUserId)
        )
      );
  }, [data, currentUserId]);

  const [search, setSearch] = useState('');
  const [chipFilter, setChipFilter] = useState<ChipFilter>('ALL');
  const [viewing, setViewing] = useState<Publication | null>(null);
  const [rejecting, setRejecting] = useState<Publication | null>(null);
  const [requestingChanges, setRequestingChanges] =
    useState<Publication | null>(null);
  const [isForwarding, setIsForwarding] = useState(false);
  const [successMessage, setSuccessMessage] = useState<{
    variant: 'success' | 'danger' | 'warning';
    title: string;
    message: string;
  } | null>(null);

  const counts = useMemo(
    () => ({
      ALL: publications.length,
      PENDING_TEAM_REVIEW: publications.filter(
        (p) => p.status === 'PENDING_TEAM_REVIEW'
      ).length,
      CHANGES_REQUESTED: publications.filter(
        (p) => p.status === 'CHANGES_REQUESTED'
      ).length,
      APPROVED: publications.filter((p) => p.status === 'APPROVED').length,
      REJECTED: publications.filter((p) => p.status === 'REJECTED').length,
    }),
    [publications]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return publications.filter((p) => {
      const matchesChip = chipFilter === 'ALL' ? true : p.status === chipFilter;
      const matchesSearch =
        query === '' ||
        p.dataProductName.toLowerCase().includes(query) ||
        p.submittedBy.toLowerCase().includes(query) ||
        p.dataspaceName.toLowerCase().includes(query);
      return matchesChip && matchesSearch;
    });
  }, [publications, search, chipFilter]);

  const updateStatus = (
    id: string,
    status: PublicationStatus,
    extra?: Partial<Publication>
  ) => {
    // Forwarding moves a row to PENDING_APPROVAL, which is outside
    // TEAM_APPROVAL_SCOPE — drop it from local state here rather than
    // leaving a stale row that only the initial [data] effect ever
    // scoped, or it lingers under the ALL chip with the wrong status
    // label.
    setPublications((prev) =>
      prev
        .map((p) => (p.id === id ? { ...p, status, ...extra } : p))
        .filter((p) => TEAM_APPROVAL_SCOPE.includes(p.status))
    );
  };

  const handleForward = async (payload: { comment: string }) => {
    if (!viewing || !canReviewSubmission(viewing, currentUserId)) return;
    try {
      setIsForwarding(true);
      // Hands off to the organization reviewer's own queue — same record,
      // second stage. Per the approval-authority ADR, the team reviewer
      // never edits customPolicyRules — only the drafter set those, and
      // only the organization reviewer may add to them later.
      updateStatus(viewing.id, 'PENDING_APPROVAL', {
        reviewerComment: payload.comment,
      });
      setViewing(null);
      setSuccessMessage({
        variant: 'success',
        title: t('dataspace.teamApprovals.successForwarded.title'),
        message: t('dataspace.teamApprovals.successForwarded.message', {
          name: viewing.dataProductName,
        }),
      });
    } catch {
      reportGlobalError(
        'dataspace-team-approval-action-failed',
        t('dataspace.teamApprovals.actionError')
      );
    } finally {
      setIsForwarding(false);
    }
  };

  const handleReject = async (reason: string) => {
    if (!rejecting || !canReviewSubmission(rejecting, currentUserId)) return;
    try {
      updateStatus(rejecting.id, 'REJECTED', { rejectedReason: reason });
      const rejected = rejecting;
      setViewing(null);
      setRejecting(null);
      setSuccessMessage({
        variant: 'danger',
        title: t('dataspace.teamApprovals.successRejected.title'),
        message: t('dataspace.teamApprovals.successRejected.message', {
          name: rejected.dataProductName,
        }),
      });
    } catch {
      reportGlobalError(
        'dataspace-team-approval-action-failed',
        t('dataspace.teamApprovals.actionError')
      );
    }
  };

  const handleRequestChanges = async (reason: string) => {
    if (
      !requestingChanges ||
      !canReviewSubmission(requestingChanges, currentUserId)
    )
      return;
    try {
      updateStatus(requestingChanges.id, 'CHANGES_REQUESTED', {
        changesRequestedReason: reason,
      });
      const target = requestingChanges;
      setViewing(null);
      setRequestingChanges(null);
      setSuccessMessage({
        variant: 'warning',
        title: t('dataspace.teamApprovals.successChangesRequested.title'),
        message: t('dataspace.teamApprovals.successChangesRequested.message', {
          name: target.dataProductName,
        }),
      });
    } catch {
      reportGlobalError(
        'dataspace-team-approval-action-failed',
        t('dataspace.teamApprovals.actionError')
      );
    }
  };

  const chips: { key: ChipFilter; label: string }[] = [
    { key: 'ALL', label: t('dataspace.teamApprovals.filters.all') },
    {
      key: 'PENDING_TEAM_REVIEW',
      label: t('dataspace.teamApprovals.filters.awaitingReview'),
    },
    {
      key: 'CHANGES_REQUESTED',
      label: t('dataspace.teamApprovals.filters.changesRequested'),
    },
    { key: 'APPROVED', label: t('dataspace.teamApprovals.filters.approved') },
    { key: 'REJECTED', label: t('dataspace.teamApprovals.filters.rejected') },
  ];

  const columns: Column<Publication>[] = [
    {
      key: 'name',
      header: t('dataspace.teamApprovals.table.publication'),
      widthClass: 'w-[28%]',
      mobilePrimary: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="text-[13.5px] font-medium text-gray-800 truncate">
            {row.dataProductName}
          </p>
          <p className="text-[12px] text-gray-500 truncate">
            {row.dataProductDomain}
          </p>
        </div>
      ),
    },
    {
      key: 'submittedBy',
      header: t('dataspace.teamApprovals.table.submittedBy'),
      widthClass: 'w-[12%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.submittedBy}</span>
      ),
    },
    {
      key: 'dataspace',
      header: t('dataspace.teamApprovals.table.dataspace'),
      widthClass: 'w-[18%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.dataspaceName}</span>
      ),
    },
    {
      key: 'submitted',
      header: t('dataspace.teamApprovals.table.submitted'),
      widthClass: 'w-[11%]',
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
      key: 'status',
      header: t('dataspace.teamApprovals.table.status'),
      widthClass: 'w-[11%]',
      render: (row) => (
        <Status
          status={STATUS_META[row.status]}
          label={STATUS_LABEL[row.status]}
        />
      ),
    },
    {
      key: 'actions',
      header: t('dataspace.teamApprovals.table.actions'),
      widthClass: 'w-[16%]',
      mobileHideLabel: true,
      // Reject/Request changes/Forward all live in the review modal's
      // footer now
      render: (row) => {
        const canReview = row.status === 'PENDING_TEAM_REVIEW';
        return (
          <div className="flex items-center justify-end gap-2 flex-nowrap whitespace-nowrap">
            <Button
              variant={canReview ? 'primary' : 'neutral'}
              size="sm"
              icon={canReview ? undefined : Eye}
              iconPlacement="start"
              onClick={() => setViewing(row)}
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

      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.teamApprovals.searchPlaceholder')}
          className="flex-1"
        />
        <FilterPanel
          label={t('dataspace.teamApprovals.filtersLabel')}
          clearLabel={t('dataspace.teamApprovals.clearAll')}
          activeCount={chipFilter !== 'ALL' ? 1 : 0}
          onClear={() => setChipFilter('ALL')}
          sections={[
            {
              type: 'radio-list',
              label: t('dataspace.teamApprovals.table.status'),
              value: chipFilter,
              onChange: (v) => setChipFilter(v as ChipFilter),
              options: chips.map((chip) => ({
                value: chip.key,
                label: chip.label,
                count: counts[chip.key],
              })),
            },
          ]}
        />
      </div>

      <EntityTable<Publication>
        columns={columns}
        rows={filtered}
        rowKey={(row) => row.id}
        minWidthClass="min-w-[1040px]"
        isLoading={isLoading}
        loadingState={<PageLoader />}
        emptyState={
          <EmptyState
            icon={Inbox}
            title={t('dataspace.teamApprovals.emptyState.title')}
            description={t('dataspace.teamApprovals.emptyState.description')}
          />
        }
      />

      <TeamPublicationReviewModal
        publication={viewing}
        // Hidden (not unmounted) while Reject/Request changes is up front,
        // so a cancel there reopens this with the comment and tab the
        // reviewer already had — see the prop's own comment for why.
        isOpen={!!viewing && !rejecting && !requestingChanges}
        onClose={() => setViewing(null)}
        onForward={handleForward}
        isForwarding={isForwarding}
        onRejectClick={() => {
          if (!viewing) return;
          setRejecting(viewing);
        }}
        onRequestChangesClick={() => {
          if (!viewing) return;
          setRequestingChanges(viewing);
        }}
      />

      {rejecting && (
        <RejectPublicationModal
          publication={rejecting}
          onClose={() => setRejecting(null)}
          onSubmit={handleReject}
        />
      )}

      {requestingChanges && (
        <RequestChangesModal
          publication={requestingChanges}
          onClose={() => setRequestingChanges(null)}
          onSubmit={handleRequestChanges}
        />
      )}

      {successMessage && (
        <ConfirmationModal
          variant={successMessage.variant}
          solidIcon
          title={successMessage.title}
          message={successMessage.message}
          confirmLabel={t('dataspace.teamApprovals.closeButton')}
          onClose={() => setSuccessMessage(null)}
        />
      )}
    </div>
  );
}
