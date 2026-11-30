import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { Inbox, Eye, X } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Pagination from '@/common/components/ui/Pagination';
import Button from '@/common/components/ui/Button';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { useDataspaceRoles } from '../hooks';
import { ReceivedRequestStatusBadge } from '../status';
import {
  useListReceivedRequestsQuery,
  type ApiReceivedRequest,
} from '../dataspace-api';
import {
  canDecide,
  idFromQuery,
  isReviewFilter,
  receivedRequestState,
  REVIEW_FILTERS,
  type ReviewFilter,
} from '../received-requests';

const RECEIVED_REQUESTS_PAGE_SIZE = 20;

// The requests outside participants sent for the tenant's publications.
export default function RequestsReceivedListView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();
  const { isManager } = useDataspaceRoles();

  // ?status= and ?publication= open the list filtered.
  const { status: statusQuery, publication: publicationQuery } = router.query;
  const [filter, setFilter] = useState<ReviewFilter>(() =>
    isReviewFilter(statusQuery) ? statusQuery : 'all'
  );
  const [publication, setPublication] = useState<number | undefined>(() =>
    idFromQuery(publicationQuery)
  );
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (isReviewFilter(statusQuery)) {
      setFilter(statusQuery);
      setPage(1);
    }
  }, [statusQuery]);
  useEffect(() => {
    setPublication(idFromQuery(publicationQuery));
    setPage(1);
  }, [publicationQuery]);

  const { data, isLoading, isFetching, isError, refetch } =
    useListReceivedRequestsQuery({
      reviewStatus: filter === 'all' ? undefined : filter,
      publication,
      page,
      pageSize: RECEIVED_REQUESTS_PAGE_SIZE,
    });
  const { data: pending } = useListReceivedRequestsQuery({
    reviewStatus: 'pending',
    pageSize: 1,
  });
  const pendingCount = pending?.count ?? 0;

  const rows = data?.results ?? [];
  const productName = rows[0]?.publication.product_name;
  const filtered = filter !== 'all' || publication !== undefined;

  const changeFilter = (value: ReviewFilter) => {
    setFilter(value);
    setPage(1);
  };
  const clearPublication = () => {
    setPublication(undefined);
    setPage(1);
  };
  const open = (r: ApiReceivedRequest) =>
    router.push(`/dataspace/requests-received/${r.id}`);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.receivedRequests.list.pageTitle')}
        subtitle={t('dataspace.receivedRequests.list.pageSubtitle')}
        className="mb-0"
      />

      {pendingCount > 0 && (
        <NotificationBanner
          variant="warning"
          icon={Inbox}
          title={
            isManager
              ? t('dataspace.receivedRequests.list.pendingBannerManager', {
                  count: pendingCount,
                })
              : t('dataspace.receivedRequests.list.pendingBannerOthers', {
                  count: pendingCount,
                })
          }
          description={
            isManager
              ? t('dataspace.receivedRequests.list.pendingBannerManagerHint')
              : t('dataspace.receivedRequests.list.pendingBannerOthersHint')
          }
          action={{
            href: '/dataspace/requests-received?status=pending',
            label: t('dataspace.receivedRequests.list.pendingBannerAction'),
          }}
        />
      )}

      {isError ? (
        <div className="bg-white rounded-[16px] border border-border">
          <ErrorState
            title={t('dataspace.receivedRequests.list.loadFailed')}
            onRetry={() => refetch()}
            retryLabel={t('dataspace.receivedRequests.list.retry')}
          />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            {publication !== undefined ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-gray-50 px-3 py-1 text-sm text-fg">
                {productName
                  ? t('dataspace.receivedRequests.list.forPublication', {
                      name: productName,
                    })
                  : t('dataspace.receivedRequests.list.forOnePublication')}
                <button
                  type="button"
                  onClick={clearPublication}
                  aria-label={t(
                    'dataspace.receivedRequests.list.clearPublication'
                  )}
                  className="text-fg-subtle hover:text-fg"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ) : (
              <span />
            )}
            <FilterPanel
              label={t('dataspace.receivedRequests.list.filtersLabel')}
              clearLabel={t('dataspace.receivedRequests.list.clearAllLabel')}
              activeCount={filter !== 'all' ? 1 : 0}
              onClear={() => changeFilter('all')}
              sections={[
                {
                  type: 'radio-list',
                  label: t(
                    'dataspace.receivedRequests.list.statusFilterSectionLabel'
                  ),
                  value: filter,
                  onChange: (v) => changeFilter(v as ReviewFilter),
                  options: REVIEW_FILTERS.map((f) => ({
                    value: f,
                    label: t(`dataspace.receivedRequests.list.filters.${f}`),
                  })),
                },
              ]}
            />
          </div>

          <EntityTable<ApiReceivedRequest>
            rowKey={(r) => String(r.id)}
            rows={rows}
            isLoading={isLoading}
            loadingState={<PageLoader />}
            emptyState={
              <EmptyState
                icon={Inbox}
                title={
                  filtered
                    ? t('dataspace.receivedRequests.list.noRequestsMatch')
                    : t('dataspace.receivedRequests.list.noRequestsYet')
                }
                description={
                  filtered
                    ? t('dataspace.receivedRequests.list.adjustFilterDesc')
                    : t('dataspace.receivedRequests.list.noRequestsYetDesc')
                }
              />
            }
            columns={
              [
                {
                  key: 'requester',
                  header: t(
                    'dataspace.receivedRequests.list.requesterColumnHeader'
                  ),
                  widthClass: 'w-[32%]',
                  mobilePrimary: true,
                  render: (r) => (
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-fg truncate">
                        {r.requester_org ||
                          t('dataspace.receivedRequests.unnamedRequester')}
                      </p>
                      <p
                        className="text-xs text-gray-500 font-mono mt-0.5 truncate"
                        title={r.requester_did}
                      >
                        {r.requester_did}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'publication',
                  header: t(
                    'dataspace.receivedRequests.list.publicationColumnHeader'
                  ),
                  widthClass: 'w-[24%]',
                  render: (r) => (
                    <span className="text-sm text-gray-700 truncate block">
                      {r.publication.product_name}
                    </span>
                  ),
                },
                {
                  key: 'received',
                  header: t(
                    'dataspace.receivedRequests.list.receivedColumnHeader'
                  ),
                  widthClass: 'w-[16%]',
                  render: (r) => (
                    <span className="text-sm text-gray-500">
                      {formatDateTime(r.requested_at, dateLocale)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: t(
                    'dataspace.receivedRequests.list.statusColumnHeader'
                  ),
                  widthClass: 'w-[16%]',
                  render: (r) => (
                    <ReceivedRequestStatusBadge
                      state={receivedRequestState(r)}
                    />
                  ),
                },
                {
                  key: 'action',
                  header: '',
                  widthClass: 'w-[12%]',
                  mobileHideLabel: true,
                  render: (r) => (
                    <div className="flex justify-end">
                      {canDecide(r, isManager) ? (
                        <Button variant="primary" onClick={() => open(r)}>
                          {t('dataspace.receivedRequests.list.reviewLink')}
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          icon={Eye}
                          onClick={() => open(r)}
                        >
                          {t('dataspace.receivedRequests.list.viewLink')}
                        </Button>
                      )}
                    </div>
                  ),
                },
              ] satisfies Column<ApiReceivedRequest>[]
            }
          />

          <Pagination
            currentPage={page}
            totalItems={data?.count ?? 0}
            pageSize={RECEIVED_REQUESTS_PAGE_SIZE}
            onPageChange={setPage}
            isLoading={isFetching}
          />
        </>
      )}
    </div>
  );
}
