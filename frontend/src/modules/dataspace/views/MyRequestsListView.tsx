import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { Send, Eye, Plus } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Button from '@/common/components/ui/Button';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { useDataspaceRoles } from '../hooks';
import { OutgoingRequestStatusBadge } from '../status';
import {
  useListOutgoingRequestsQuery,
  type ApiOutgoingRequest,
} from '../dataspace-api';
import {
  isOutgoingRequestFilter,
  matchesFilter,
  OUTGOING_REQUEST_FILTERS,
  type OutgoingRequestFilter,
} from '../outgoing-requests';
import { OutgoingRequestFormModal } from '../components/OutgoingRequestFormModal';

function matchesSearch(r: ApiOutgoingRequest, search: string) {
  if (!search) return true;
  const s = search.toLowerCase();
  return (
    r.asset_id.toLowerCase().includes(s) ||
    r.publisher_did.toLowerCase().includes(s) ||
    r.purpose.toLowerCase().includes(s)
  );
}

// The requests the tenant sent for outside data (ADR §8: scoped to the
// tenant), plus the viewer's own drafts. Drafting is the dataspace_user's;
// the manager's steps are on each request's own page.
export default function MyRequestsListView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const { isUser } = useDataspaceRoles();
  const { data, isLoading, isError, refetch } = useListOutgoingRequestsQuery();
  const [filter, setFilter] = useState<OutgoingRequestFilter>('all');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  // ?status= opens the list on one filter (the overview links to it), and
  // ?new=1 opens the form. ?from=catalogue is where the old catalogue
  // addresses land; ?discarded=1 is where a discarded draft's page sends you.
  const { status: statusQuery, new: newQuery, from, discarded } = router.query;
  useEffect(() => {
    if (isOutgoingRequestFilter(statusQuery)) setFilter(statusQuery);
  }, [statusQuery]);
  useEffect(() => {
    if (newQuery === '1' && isUser) setFormOpen(true);
  }, [newQuery, isUser]);
  const fromCatalogue = from === 'catalogue';

  const filtered = useMemo(
    () =>
      (data ?? []).filter(
        (r) => matchesFilter(r.status, filter) && matchesSearch(r, search)
      ),
    [data, filter, search]
  );

  // Counts reflect the current search term but not the currently selected
  // status filter, so every option shows how many results it would surface.
  const filterCounts = useMemo(() => {
    const searched = (data ?? []).filter((r) => matchesSearch(r, search));
    return Object.fromEntries(
      OUTGOING_REQUEST_FILTERS.map((f) => [
        f,
        searched.filter((r) => matchesFilter(r.status, f)).length,
      ])
    ) as Record<OutgoingRequestFilter, number>;
  }, [data, search]);

  const open = (r: ApiOutgoingRequest) =>
    router.push(`/dataspace/my-requests/${r.id}`);

  const nothingYet = (data ?? []).length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.outgoingRequests.list.pageTitle')}
        subtitle={t('dataspace.outgoingRequests.list.pageSubtitle')}
        className="mb-0"
        action={
          isUser ? (
            <Button
              variant="primary"
              size="md"
              icon={Plus}
              onClick={() => setFormOpen(true)}
            >
              {t('dataspace.outgoingRequests.list.newRequestButton')}
            </Button>
          ) : undefined
        }
      />

      {discarded === '1' && (
        <InlineAlert
          variant="success"
          message={t('dataspace.outgoingRequests.actions.discarded')}
        />
      )}

      {fromCatalogue && (
        <InlineAlert
          variant="info"
          message={t('dataspace.outgoingRequests.list.catalogueLater')}
        />
      )}

      {isError ? (
        <div className="bg-white rounded-[16px] border border-border">
          <ErrorState
            title={t('dataspace.outgoingRequests.list.loadFailed')}
            onRetry={() => refetch()}
            retryLabel={t('dataspace.outgoingRequests.list.retry')}
          />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t(
                'dataspace.outgoingRequests.list.searchPlaceholder'
              )}
              className="flex-1"
            />
            <FilterPanel
              label={t('dataspace.outgoingRequests.list.filtersLabel')}
              clearLabel={t('dataspace.outgoingRequests.list.clearAllLabel')}
              activeCount={filter !== 'all' ? 1 : 0}
              onClear={() => setFilter('all')}
              sections={[
                {
                  type: 'radio-list',
                  label: t(
                    'dataspace.outgoingRequests.list.statusFilterSectionLabel'
                  ),
                  value: filter,
                  onChange: (v) => setFilter(v as OutgoingRequestFilter),
                  options: OUTGOING_REQUEST_FILTERS.map((f) => ({
                    value: f,
                    label: t(`dataspace.outgoingRequests.list.filters.${f}`),
                    count: filterCounts[f],
                  })),
                },
              ]}
            />
          </div>

          <EntityTable<ApiOutgoingRequest>
            rowKey={(r) => r.id}
            rows={filtered}
            isLoading={isLoading}
            loadingState={<PageLoader />}
            emptyState={
              <EmptyState
                icon={Send}
                title={
                  search
                    ? t(
                        'dataspace.outgoingRequests.list.noRequestsMatchSearch',
                        { search }
                      )
                    : nothingYet
                      ? t('dataspace.outgoingRequests.list.noRequestsYet')
                      : t(
                          'dataspace.outgoingRequests.list.noRequestsMatchFilters'
                        )
                }
                description={
                  nothingYet && !search && filter === 'all'
                    ? isUser
                      ? t(
                          'dataspace.outgoingRequests.list.noRequestsYetUserDesc'
                        )
                      : t(
                          'dataspace.outgoingRequests.list.noRequestsYetManagerDesc'
                        )
                    : t(
                        'dataspace.outgoingRequests.list.adjustSearchOrFilterDesc'
                      )
                }
              />
            }
            columns={
              [
                {
                  key: 'asset',
                  header: t(
                    'dataspace.outgoingRequests.list.assetColumnHeader'
                  ),
                  // Asset IDs often share a long prefix, so this column gets the
                  // room and the full ID and DID show on hover.
                  widthClass: 'w-[36%]',
                  mobilePrimary: true,
                  render: (r) => (
                    <div className="min-w-0">
                      <p
                        className="text-sm font-mono text-fg truncate"
                        title={r.asset_id}
                      >
                        {r.asset_id}
                      </p>
                      <p
                        className="text-xs text-gray-500 mt-0.5 truncate"
                        title={r.publisher_did}
                      >
                        {t('dataspace.outgoingRequests.list.fromPublisher', {
                          publisher: r.publisher_did,
                        })}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'purpose',
                  header: t(
                    'dataspace.outgoingRequests.list.purposeColumnHeader'
                  ),
                  widthClass: 'w-[22%]',
                  render: (r) => (
                    <span
                      className="text-sm text-gray-700 truncate block"
                      title={r.purpose}
                    >
                      {r.purpose}
                    </span>
                  ),
                },
                {
                  key: 'created',
                  header: t(
                    'dataspace.outgoingRequests.list.createdColumnHeader'
                  ),
                  widthClass: 'w-[16%]',
                  render: (r) => (
                    <span className="text-sm text-gray-500">
                      {formatDateTime(r.created_at, dateLocale)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: t(
                    'dataspace.outgoingRequests.list.statusColumnHeader'
                  ),
                  widthClass: 'w-[16%]',
                  render: (r) => (
                    <OutgoingRequestStatusBadge status={r.status} />
                  ),
                },
                {
                  key: 'action',
                  header: '',
                  widthClass: 'w-[10%]',
                  mobileHideLabel: true,
                  render: (r) => (
                    <div className="flex justify-end">
                      <Button
                        variant="ghost"
                        icon={Eye}
                        onClick={() => open(r)}
                      >
                        {t('dataspace.outgoingRequests.list.viewLink')}
                      </Button>
                    </div>
                  ),
                },
              ] satisfies Column<ApiOutgoingRequest>[]
            }
          />
        </>
      )}

      {isUser && (
        <OutgoingRequestFormModal
          isOpen={formOpen}
          draft={null}
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => {
            setFormOpen(false);
            router.push(`/dataspace/my-requests/${saved.id}?created=1`);
          }}
        />
      )}
    </div>
  );
}
