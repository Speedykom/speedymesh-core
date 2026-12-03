import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { Package, Eye, Share2 } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable from '@/common/components/ui/EntityTable';
import type { Column } from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { useCurrentUserId, useDataspaceRoles } from '../hooks';
import {
  useListDataspacesQuery,
  useListPublicationsQuery,
} from '../dataspace-api';
import { dataspaceNameById, publicationFromApi } from '../publication-mappers';
import {
  isOwnPublication,
  isPublicationFilter,
  matchesPublicationFilter,
  matchesPublicationSearch,
  PUBLICATION_FILTERS,
  type PublicationFilter,
} from '../publications';
import type { SharedPublication } from '../interface';
import PublishModal from '../components/PublishModal';
import { PublicationStatusBadge } from '../status';

type Owner = 'everyone' | 'mine';

// What the list says after the detail page sent the person back here, since
// that page unmounts right as its action completes and can't say it itself.
const RETURN_NOTICES = {
  withdrawn: {
    titleKey: 'dataspace.publicationDetail.cancelSuccessTitle',
    messageKey: 'dataspace.publicationDetail.cancelSubmissionToast',
  },
  discarded: {
    titleKey: 'dataspace.myShares.discardedTitle',
    messageKey: 'dataspace.myShares.discardedMessage',
  },
} as const;
type ReturnNotice = keyof typeof RETURN_NOTICES;

export default function PublicationsListView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const { isUser, isLoading: rolesLoading } = useDataspaceRoles();
  const currentUserId = useCurrentUserId();

  // Every dataspace role reads the organization's publications (drafts only
  // to their drafter). Only a dataspace_user drafts; a dataspace_manager
  // oversees them, revoked ones included (ADR §2, SPEED-2223).
  const source = useListPublicationsQuery(undefined, { skip: rolesLoading });
  const { data: dataspaces } = useListDataspacesQuery(undefined, {
    skip: rolesLoading,
  });

  const rows = useMemo<SharedPublication[]>(
    () => (source.data ?? []).map(publicationFromApi),
    [source.data]
  );

  const [filter, setFilter] = useState<PublicationFilter>('all');
  const [owner, setOwner] = useState<Owner>('everyone');
  const [search, setSearch] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);
  const [returnNotice, setReturnNotice] = useState<ReturnNotice | null>(null);

  // ?status= opens the list filtered (the Overview links here that way).
  // "pending" and "live" keep working; anything unknown shows everything.
  useEffect(() => {
    const q = router.query.status;
    setFilter(isPublicationFilter(q) ? q : 'all');
  }, [router.query.status]);

  // ?share=1 opens the wizard: the person is back from creating a data
  // product to share (share-return.ts). Only a dataspace_user drafts.
  useEffect(() => {
    if (rolesLoading || !router.query.share) return;
    const rest = { ...router.query };
    delete rest.share;
    if (isUser) setPublishOpen(true);
    router.replace({ pathname: router.pathname, query: rest }, undefined, {
      shallow: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.share, rolesLoading, isUser]);

  useEffect(() => {
    const { cancelled, discarded, ...rest } = router.query;
    if (!cancelled && !discarded) return;
    setReturnNotice(discarded ? 'discarded' : 'withdrawn');
    router.replace({ pathname: router.pathname, query: rest }, undefined, {
      shallow: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.cancelled, router.query.discarded]);

  const label = (p: SharedPublication) =>
    dataspaceNameById(dataspaces, p.dataspaceId);
  const searched = rows.filter(
    (p) =>
      matchesPublicationSearch(p, search, label(p)) &&
      (owner === 'everyone' || isOwnPublication(p, currentUserId))
  );
  const filtered = searched.filter((p) => matchesPublicationFilter(p, filter));
  // Each option counts what it would show for the current search and owner,
  // whatever status is picked now.
  const filterCounts = Object.fromEntries(
    PUBLICATION_FILTERS.map((f) => [
      f,
      searched.filter((p) => matchesPublicationFilter(p, f)).length,
    ])
  ) as Record<PublicationFilter, number>;
  const narrowed = !!search || filter !== 'all' || owner === 'mine';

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
            activeCount={
              (filter !== 'all' ? 1 : 0) + (owner === 'mine' ? 1 : 0)
            }
            onClear={() => {
              setFilter('all');
              setOwner('everyone');
            }}
            sections={[
              // A manager who doesn't draft has no publications of their own.
              ...(isUser
                ? [
                    {
                      type: 'chip-group' as const,
                      label: t(
                        'dataspace.publicationsList.ownerFilterSectionLabel'
                      ),
                      value: owner,
                      onChange: (v: string) => setOwner(v as Owner),
                      options: [
                        {
                          value: 'everyone',
                          label: t('dataspace.publicationsList.ownerEveryone'),
                        },
                        {
                          value: 'mine',
                          label: t('dataspace.publicationsList.ownerMine'),
                        },
                      ],
                    },
                  ]
                : []),
              {
                type: 'radio-list' as const,
                label: t('dataspace.publicationsList.statusFilterSectionLabel'),
                value: filter,
                onChange: (v: string) => setFilter(v as PublicationFilter),
                options: PUBLICATION_FILTERS.map((f) => ({
                  value: f,
                  label: t(`dataspace.publicationsList.filters.${f}`),
                  count: filterCounts[f],
                })),
              },
            ]}
          />
        </div>
      </div>

      {source.isError ? (
        <div className="bg-white rounded-[16px] border border-border">
          <ErrorState
            title={t('dataspace.publicationsList.loadFailed')}
            onRetry={() => source.refetch()}
            retryLabel={t('dataspace.publicationsList.retry')}
          />
        </div>
      ) : (
        <EntityTable<SharedPublication>
          rowKey={(p) => String(p.id)}
          rows={filtered}
          isLoading={rolesLoading || source.isLoading}
          loadingState={
            <div className="flex items-center justify-center py-12">
              <PageLoader />
            </div>
          }
          emptyState={
            <EmptyState
              icon={Package}
              title={
                search
                  ? t('dataspace.publicationsList.noSharesMatchSearch', {
                      search,
                    })
                  : rows.length === 0
                    ? t('dataspace.publicationsList.noSharesYet')
                    : t('dataspace.publicationsList.noSharesMatchFilters')
              }
              description={
                rows.length === 0 && !narrowed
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
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-[#0b0b0b] truncate">
                      {p.dataProductName}
                    </p>
                    <p
                      className="text-xs text-[#6b7280] mt-0.5 font-mono truncate"
                      title={p.assetId}
                    >
                      {p.assetId}
                    </p>
                  </div>
                ),
              },
              {
                key: 'dataspace',
                header: t('dataspace.publicationsList.dataspaceColumnHeader'),
                render: (p) => (
                  <span className="text-sm text-[#374151] truncate block">
                    {label(p)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: t('dataspace.publicationsList.statusColumnHeader'),
                render: (p) => (
                  <PublicationStatusBadge
                    status={p.status}
                    visibility={p.visibility}
                  />
                ),
              },
              {
                key: 'drafter',
                header: t('dataspace.publicationsList.drafterColumnHeader'),
                render: (p) => (
                  <span className="text-sm text-[#374151] truncate block">
                    {isOwnPublication(p, currentUserId)
                      ? t('dataspace.publicationsList.you')
                      : (p.draftedByName ??
                        t('dataspace.publicationsList.unknownPerson'))}
                  </span>
                ),
              },
              {
                key: 'date',
                header: t('dataspace.publicationsList.createdColumnHeader'),
                render: (p) => (
                  <span className="text-sm text-[#6b7280]">
                    {p.createdAt
                      ? formatDateTime(p.createdAt, dateLocale)
                      : '—'}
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
            ] satisfies Column<SharedPublication>[]
          }
        />
      )}

      <PublishModal
        isOpen={publishOpen}
        onClose={() => setPublishOpen(false)}
      />

      {returnNotice && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(RETURN_NOTICES[returnNotice].titleKey)}
          message={t(RETURN_NOTICES[returnNotice].messageKey)}
          confirmLabel={t('buttons.close')}
          onClose={() => setReturnNotice(null)}
        />
      )}
    </div>
  );
}
