import { useTranslation } from 'react-i18next';
import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  Package,
  Eye,
  Clock,
  Ban,
  XCircle,
  ShieldAlert,
  CheckCircle2,
  Pencil,
  Share2,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable from '@/common/components/ui/EntityTable';
import type { Column } from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { formatRelativeTime } from '@/common/utils/datetime';
import { usePublications, useDataspaceRoles } from '../hooks';
import type { Publication, PublicationStatus, Visibility } from '../interface';
import PublishModal from '../components/PublishModal';

type FilterKey =
  | 'all'
  | 'pending'
  | 'live'
  | 'unlisted'
  | 'rejected'
  | 'refused'
  | 'revoked';

// Hardcoded here for now — not a shared component.
const PUBLICATION_STATUS_STYLE: Record<
  PublicationStatus,
  { labelKey: string; cls: string; iconBg: string; icon: typeof Clock }
> = {
  // Same visual treatment as PENDING_APPROVAL — from the submitter's own
  // view both stages just read as "still pending."
  PENDING_TEAM_REVIEW: {
    labelKey: 'dataspace.publicationsList.statusPendingApproval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  PENDING_APPROVAL: {
    labelKey: 'dataspace.publicationsList.statusPendingApproval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  // Distinct from the other pending states: this one is back in the
  // drafter's own court, not awaiting anyone else's review.
  CHANGES_REQUESTED: {
    labelKey: 'dataspace.publicationsList.statusChangesRequested',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Pencil,
  },
  APPROVED: {
    labelKey: 'dataspace.publicationsList.statusLive',
    cls: 'bg-primary-50 text-primary-700 border border-primary-200',
    iconBg: 'bg-primary/15',
    icon: CheckCircle2,
  },
  REJECTED: {
    labelKey: 'dataspace.publicationsList.statusRejected',
    cls: 'bg-red-50 text-red-700 border border-red-200',
    iconBg: 'bg-red-100',
    icon: XCircle,
  },
  DATASPACE_REFUSED: {
    labelKey: 'dataspace.publicationsList.statusRefusedByDataspace',
    cls: 'bg-orange-50 text-orange-700 border border-orange-200',
    iconBg: 'bg-orange-100',
    icon: ShieldAlert,
  },
  REVOKED: {
    labelKey: 'dataspace.publicationsList.statusRevoked',
    cls: 'bg-gray-50 text-gray-600 border border-gray-200',
    iconBg: 'bg-gray-200',
    icon: Ban,
  },
};

function PublicationStatusChip({
  status,
  visibility,
}: {
  status: PublicationStatus;
  visibility?: Visibility;
}) {
  const { t } = useTranslation();
  const s = PUBLICATION_STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}
      >
        <span
          className={`inline-flex items-center justify-center rounded-full p-0.5 ${s.iconBg}`}
        >
          <Icon className="h-3 w-3 flex-shrink-0" />
        </span>
        {t(s.labelKey)}
      </span>
      {status === 'APPROVED' && visibility === 'UNLISTED' && (
        <span className="text-[11px] text-[#6b7280] italic">
          {t('dataspace.publicationsList.unlistedTag')}
        </span>
      )}
    </span>
  );
}

const FILTERS: { key: FilterKey; labelKey: string }[] = [
  { key: 'all', labelKey: 'dataspace.publicationsList.filterAll' },
  {
    key: 'pending',
    labelKey: 'dataspace.publicationsList.filterPendingApproval',
  },
  { key: 'live', labelKey: 'dataspace.publicationsList.filterLiveListed' },
  {
    key: 'unlisted',
    labelKey: 'dataspace.publicationsList.filterLiveUnlisted',
  },
  { key: 'rejected', labelKey: 'dataspace.publicationsList.filterRejected' },
  {
    key: 'refused',
    labelKey: 'dataspace.publicationsList.filterRefusedByDataspace',
  },
  { key: 'revoked', labelKey: 'dataspace.publicationsList.filterRevoked' },
];

function matchesSearch(p: Publication, search: string) {
  if (!search) return true;
  const s = search.toLowerCase();
  return (
    p.dataProductName.toLowerCase().includes(s) ||
    p.dataspaceName.toLowerCase().includes(s) ||
    p.assetId.toLowerCase().includes(s)
  );
}

function matchesFilter(p: Publication, key: FilterKey) {
  if (key === 'pending')
    return (
      p.status === 'PENDING_APPROVAL' || p.status === 'PENDING_TEAM_REVIEW'
    );
  if (key === 'live')
    return p.status === 'APPROVED' && p.visibility === 'LISTED';
  if (key === 'unlisted')
    return p.status === 'APPROVED' && p.visibility === 'UNLISTED';
  if (key === 'rejected') return p.status === 'REJECTED';
  if (key === 'refused') return p.status === 'DATASPACE_REFUSED';
  if (key === 'revoked') return p.status === 'REVOKED';
  return true;
}

export default function PublicationsListView() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading } = usePublications();
  // A dataspace_manager without dataspace_user reads this list but doesn't
  // draft (ADR §2).
  const { isUser } = useDataspaceRoles();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState(false);

  // Shows the cancellation confirmation here after PublicationDetailView
  // redirects back, since that page is unmounting right as the action
  // completes and can't show it itself.
  useEffect(() => {
    if (router.query.cancelled) {
      setCancelledNotice(true);
      const rest = { ...router.query };
      delete rest.cancelled;
      router.replace({ pathname: router.pathname, query: rest }, undefined, {
        shallow: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.cancelled]);

  useEffect(() => {
    const q = router.query.status;
    if (q === 'live') setFilter('live');
    else if (q === 'pending') setFilter('pending');
    else if (q === 'revoked') setFilter('revoked');
    else if (q === 'rejected') setFilter('rejected');
    else if (q === 'refused') setFilter('refused');
    else if (q === 'unlisted') setFilter('unlisted');
  }, [router.query.status]);

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter(
      (p) => matchesFilter(p, filter) && matchesSearch(p, search)
    );
  }, [data, filter, search]);

  // Counts reflect the current search term but not the currently selected
  // status filter, so every option shows how many results it would surface.
  const filterCounts = useMemo(() => {
    const searched = (data ?? []).filter((p) => matchesSearch(p, search));
    return Object.fromEntries(
      FILTERS.map((f) => [
        f.key,
        searched.filter((p) => matchesFilter(p, f.key)).length,
      ])
    ) as Record<FilterKey, number>;
  }, [data, search]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.publicationsList.pageTitle')}
        subtitle={t('dataspace.publicationsList.pageSubtitle')}
        className="mb-0"
      />

      {/* Toolbar: search, the main action and the filters, in one row (same as the data products page) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t(
            'dataspace.publicationsList.searchPublicationsPlaceholder'
          )}
        />
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 w-full sm:w-auto">
          {isUser && (
            <Button
              className="w-full sm:w-auto"
              variant="primary"
              size="lg"
              icon={Share2}
              onClick={() => setPublishOpen(true)}
            >
              {t('dataspace.publicationsList.shareProductButton')}
            </Button>
          )}
          <FilterPanel
            className="w-full sm:w-auto"
            label={t('dataspace.publicationsList.filtersLabel')}
            clearLabel={t('dataspace.publicationsList.clearAllLabel')}
            activeCount={filter !== 'all' ? 1 : 0}
            onClear={() => setFilter('all')}
            sections={[
              {
                type: 'radio-list',
                label: t('dataspace.publicationsList.statusFilterSectionLabel'),
                value: filter,
                onChange: (v) => setFilter(v as FilterKey),
                options: FILTERS.map((f) => ({
                  value: f.key,
                  label: t(f.labelKey),
                  count: filterCounts[f.key],
                })),
              },
            ]}
          />
        </div>
      </div>

      <EntityTable<Publication>
        rowKey={(p) => p.id}
        rows={filtered}
        isLoading={isLoading}
        loadingState={<PageLoader />}
        emptyState={
          <EmptyState
            icon={Package}
            title={
              search
                ? t('dataspace.publicationsList.noSharesMatchSearch', {
                    search,
                  })
                : (data ?? []).length === 0
                  ? t('dataspace.publicationsList.noSharesYet')
                  : t('dataspace.publicationsList.noSharesMatchFilters')
            }
            description={
              (data ?? []).length === 0 && !search && filter === 'all'
                ? t('dataspace.publicationsList.publishToSeeHereDesc')
                : t('dataspace.publicationsList.adjustSearchOrFilterDesc')
            }
          />
        }
        columns={
          [
            {
              key: 'asset',
              header: t('dataspace.publicationsList.assetColumnHeader'),
              mobilePrimary: true,
              render: (p) => (
                <div>
                  <p className="text-[15px] font-semibold text-[#0b0b0b] truncate">
                    {p.dataProductName}
                  </p>
                  <p className="text-xs text-[#6b7280] mt-0.5 truncate">
                    {p.assetId} · {p.dataProductDomain}
                  </p>
                </div>
              ),
            },
            {
              key: 'dataspace',
              header: t('dataspace.publicationsList.dataspaceColumnHeader'),
              render: (p) => (
                <span className="text-sm text-[#374151] truncate block">
                  {p.dataspaceName}
                </span>
              ),
            },
            {
              key: 'status',
              header: t('dataspace.publicationsList.statusColumnHeader'),
              render: (p) => (
                <PublicationStatusChip
                  status={p.status}
                  visibility={p.visibility}
                />
              ),
            },
            {
              key: 'requests',
              header: t('dataspace.publicationsList.requestsColumnHeader'),
              render: (p) => (
                <span className="text-sm text-[#374151]">
                  {p.requestsCount}
                </span>
              ),
            },
            {
              key: 'activity',
              header: t('dataspace.publicationsList.lastActivityColumnHeader'),
              render: (p) => (
                <span className="text-sm text-[#6b7280]">
                  {formatRelativeTime(p.lastActivityAt)}
                </span>
              ),
            },
            {
              key: 'action',
              header: '',
              mobileHideLabel: true,
              render: (p) => (
                <div className="flex justify-end">
                  <Link
                    href={`/dataspace/publications/${p.id}`}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium h-[30px] px-3 rounded-[8px] border border-[#e5e7eb] text-[#374151] hover:bg-gray-50 hover:border-primary/40"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t('dataspace.publicationsList.viewLink')}
                  </Link>
                </div>
              ),
            },
          ] satisfies Column<Publication>[]
        }
      />

      <PublishModal
        isOpen={publishOpen}
        onClose={() => setPublishOpen(false)}
      />

      {cancelledNotice && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('dataspace.publicationDetail.cancelSuccessTitle')}
          message={t('dataspace.publicationDetail.cancelSubmissionToast')}
          confirmLabel={t('buttons.close')}
          onClose={() => setCancelledNotice(false)}
        />
      )}
    </div>
  );
}
