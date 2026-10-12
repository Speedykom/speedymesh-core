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
import { usePublications, usePolicies, useCurrentUserId } from '../hooks';
import { canReviewSubmission } from '../roles';
import type {
  Publication,
  PublicationStatus,
  CustomPolicyRule,
} from '../interface';
import { PublicationApprovalModal } from '../components/PublicationApprovalModal';
import { RejectPublicationModal } from '../components/RejectPublicationModal';

// Approvals only ever moderates publications still in play — DATASPACE_REFUSED
// and REVOKED are later lifecycle states the organization reviewer can't act
// on here.
type ChipFilter = 'ALL' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
const APPROVAL_SCOPE: PublicationStatus[] = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
];

const STATUS_META: Record<PublicationStatus, string> = {
  // Not part of APPROVAL_SCOPE below — an org admin never actually sees
  // these statuses — but the map must stay exhaustive over
  // PublicationStatus.
  PENDING_TEAM_REVIEW: 'pending',
  CHANGES_REQUESTED: 'deprecated',
  PENDING_APPROVAL: 'pending',
  APPROVED: 'approved',
  REJECTED: 'denied',
  DATASPACE_REFUSED: 'denied',
  REVOKED: 'revoked',
};

export default function ApprovalsView() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
  const currentUserId = useCurrentUserId();
  const { data, isLoading } = usePublications();
  const { data: policies } = usePolicies();

  const STATUS_LABEL: Record<PublicationStatus, string> = {
    PENDING_TEAM_REVIEW: t('dataspace.approvals.status.awaitingReview'),
    CHANGES_REQUESTED: t('dataspace.approvals.status.changesRequested'),
    PENDING_APPROVAL: t('dataspace.approvals.status.awaitingReview'),
    APPROVED: t('dataspace.approvals.status.approved'),
    REJECTED: t('dataspace.approvals.status.rejected'),
    DATASPACE_REFUSED: t('dataspace.approvals.status.refusedByDataspace'),
    REVOKED: t('dataspace.approvals.status.revoked'),
  };

  const [publications, setPublications] = useState<Publication[]>([]);
  useEffect(() => {
    if (data)
      setPublications(data.filter((p) => APPROVAL_SCOPE.includes(p.status)));
  }, [data]);

  const [search, setSearch] = useState('');
  const [chipFilter, setChipFilter] = useState<ChipFilter>('ALL');
  const [viewing, setViewing] = useState<Publication | null>(null);
  const [rejecting, setRejecting] = useState<Publication | null>(null);
  const [isApproving, setIsApproving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<{
    variant: 'success' | 'danger';
    title: string;
    message: string;
  } | null>(null);

  const counts = useMemo(
    () => ({
      ALL: publications.length,
      PENDING_APPROVAL: publications.filter(
        (p) => p.status === 'PENDING_APPROVAL'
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
    setPublications((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status, ...extra } : p))
    );
  };

  const handleApprove = async (
    target: Publication,
    payload: { addedRules: CustomPolicyRule[] }
  ) => {
    if (!canReviewSubmission(target, currentUserId)) return;
    try {
      setIsApproving(true);
      updateStatus(target.id, 'APPROVED', {
        approvedAt: new Date().toISOString(),
        // The drafter's own rules are never rewritten — the organization
        // reviewer's additions (narrowing-only, per the approval-authority
        // ADR §5) are appended alongside them, not substituted in place.
        ...(payload.addedRules.length > 0 && {
          customPolicyRules: [
            ...(target.customPolicyRules ?? []),
            ...payload.addedRules,
          ],
        }),
      });
      setViewing(null);
      setSuccessMessage({
        variant: 'success',
        title: t('dataspace.approvals.successApproved.title'),
        message: t('dataspace.approvals.successApproved.message', {
          name: target.dataProductName,
        }),
      });
    } catch {
      reportGlobalError(
        'dataspace-approval-action-failed',
        t('dataspace.approvals.actionError')
      );
    } finally {
      setIsApproving(false);
    }
  };

  const handleReject = async (reason: string) => {
    if (!rejecting || !canReviewSubmission(rejecting, currentUserId)) return;
    try {
      updateStatus(rejecting.id, 'REJECTED', { rejectedReason: reason });
      const rejected = rejecting;
      setRejecting(null);
      setSuccessMessage({
        variant: 'danger',
        title: t('dataspace.approvals.successRejected.title'),
        message: t('dataspace.approvals.successRejected.message', {
          name: rejected.dataProductName,
        }),
      });
    } catch {
      reportGlobalError(
        'dataspace-approval-action-failed',
        t('dataspace.approvals.actionError')
      );
    }
  };

  const chips: { key: ChipFilter; label: string }[] = [
    { key: 'ALL', label: t('dataspace.approvals.filters.all') },
    {
      key: 'PENDING_APPROVAL',
      label: t('dataspace.approvals.filters.awaitingReview'),
    },
    { key: 'APPROVED', label: t('dataspace.approvals.filters.approved') },
    { key: 'REJECTED', label: t('dataspace.approvals.filters.rejected') },
  ];

  const columns: Column<Publication>[] = [
    {
      key: 'name',
      header: t('dataspace.approvals.table.publication'),
      widthClass: 'w-[20%]',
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
      header: t('dataspace.approvals.table.submittedBy'),
      widthClass: 'w-[13%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.submittedBy}</span>
      ),
    },
    {
      key: 'dataspace',
      header: t('dataspace.approvals.table.dataspace'),
      widthClass: 'w-[15%]',
      render: (row) => (
        <span className="text-[13px] text-gray-700">{row.dataspaceName}</span>
      ),
    },
    {
      key: 'submitted',
      header: t('dataspace.approvals.table.submitted'),
      widthClass: 'w-[13%]',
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
      header: t('dataspace.approvals.table.status'),
      widthClass: 'w-[13%]',
      render: (row) => (
        <Status
          status={STATUS_META[row.status]}
          label={STATUS_LABEL[row.status]}
        />
      ),
    },
    {
      key: 'actions',
      header: t('dataspace.approvals.table.actions'),
      widthClass: 'w-[16%]',
      mobileHideLabel: true,
      // Matches TeamApprovalsView: Reject/Approve live in the modal's
      // footer, not here — a row with two buttons next to View, both
      // opening the same modal anyway, was heavier than it needed to be.
      render: (row) => {
        const canReview =
          row.status === 'PENDING_APPROVAL' &&
          canReviewSubmission(row, currentUserId);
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
                ? t('dataspace.approvals.actions.review')
                : t('dataspace.approvals.actions.view')}
            </Button>
          </div>
        );
      },
    },
  ];

  const viewingPolicy = policies?.find((p) => p.id === viewing?.policyId);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.approvals.heading')}
        subtitle={t('dataspace.approvals.subtitle')}
        className="mb-0"
      />

      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('dataspace.approvals.searchPlaceholder')}
          className="flex-1"
        />
        <FilterPanel
          label={t('dataspace.approvals.filtersLabel')}
          clearLabel={t('dataspace.approvals.clearAll')}
          activeCount={chipFilter !== 'ALL' ? 1 : 0}
          onClear={() => setChipFilter('ALL')}
          sections={[
            {
              type: 'radio-list',
              label: t('dataspace.approvals.table.status'),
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
        minWidthClass="min-w-[960px]"
        isLoading={isLoading}
        loadingState={<PageLoader />}
        emptyState={
          <EmptyState
            icon={Inbox}
            title={t('dataspace.approvals.emptyState.title')}
            description={t('dataspace.approvals.emptyState.description')}
          />
        }
      />

      <PublicationApprovalModal
        publication={viewing}
        policy={viewingPolicy}
        onClose={() => setViewing(null)}
        onApprove={(payload) => viewing && handleApprove(viewing, payload)}
        isApproving={isApproving}
        onRejectClick={() => {
          if (!viewing) return;
          setRejecting(viewing);
          setViewing(null);
        }}
      />

      {rejecting && (
        <RejectPublicationModal
          publication={rejecting}
          onClose={() => setRejecting(null)}
          onSubmit={handleReject}
        />
      )}

      {successMessage && (
        <ConfirmationModal
          variant={successMessage.variant}
          solidIcon
          title={successMessage.title}
          message={successMessage.message}
          confirmLabel={t('dataspace.approvals.closeButton')}
          onClose={() => setSuccessMessage(null)}
        />
      )}
    </div>
  );
}
