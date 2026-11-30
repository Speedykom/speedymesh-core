import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { ArrowLeftRight, X } from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Pagination from '@/common/components/ui/Pagination';
import {
  dateLocale as toDateLocale,
  formatDateTime,
} from '@/common/utils/datetime';
import { TransferStateBadge } from '../status';
import { useListTransfersQuery, type ApiTransfer } from '../dataspace-api';
import {
  idFromQuery,
  isTransferFilter,
  TRANSFER_STATES,
  transferErrorKey,
  type TransferFilter,
} from '../received-requests';
import { formatBytes } from '../outgoing-requests';

const TRANSFERS_PAGE_SIZE = 20;

const FILTERS: TransferFilter[] = ['all', ...TRANSFER_STATES];

// The transfers made from the tenant's publications, newest first.
export default function TransfersListView() {
  const { t, i18n } = useTranslation();
  const dateLocale = toDateLocale(i18n.language);
  const router = useRouter();

  // ?state= and ?publication= open the list filtered.
  const { state: stateQuery, publication: publicationQuery } = router.query;
  const [filter, setFilter] = useState<TransferFilter>(() =>
    isTransferFilter(stateQuery) ? stateQuery : 'all'
  );
  const [publication, setPublication] = useState<number | undefined>(() =>
    idFromQuery(publicationQuery)
  );
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (isTransferFilter(stateQuery)) {
      setFilter(stateQuery);
      setPage(1);
    }
  }, [stateQuery]);
  useEffect(() => {
    setPublication(idFromQuery(publicationQuery));
    setPage(1);
  }, [publicationQuery]);

  const { data, isLoading, isFetching, isError, refetch } =
    useListTransfersQuery({
      state: filter === 'all' ? undefined : filter,
      publication,
      page,
      pageSize: TRANSFERS_PAGE_SIZE,
    });

  const rows = data?.results ?? [];
  const productName = rows[0]?.publication.product_name;
  const filtered = filter !== 'all' || publication !== undefined;

  const changeFilter = (value: TransferFilter) => {
    setFilter(value);
    setPage(1);
  };
  const clearPublication = () => {
    setPublication(undefined);
    setPage(1);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.transfers.pageTitle')}
        subtitle={t('dataspace.transfers.pageSubtitle')}
        className="mb-0"
      />

      {isError ? (
        <div className="bg-white rounded-[16px] border border-border">
          <ErrorState
            title={t('dataspace.transfers.loadFailed')}
            onRetry={() => refetch()}
            retryLabel={t('dataspace.transfers.retry')}
          />
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            {publication !== undefined ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-gray-50 px-3 py-1 text-sm text-fg">
                {productName
                  ? t('dataspace.transfers.forPublication', {
                      name: productName,
                    })
                  : t('dataspace.transfers.forOnePublication')}
                <button
                  type="button"
                  onClick={clearPublication}
                  aria-label={t('dataspace.transfers.clearPublication')}
                  className="text-fg-subtle hover:text-fg"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ) : (
              <span />
            )}
            <FilterPanel
              label={t('dataspace.transfers.filtersLabel')}
              clearLabel={t('dataspace.transfers.clearAllLabel')}
              activeCount={filter !== 'all' ? 1 : 0}
              onClear={() => changeFilter('all')}
              sections={[
                {
                  type: 'radio-list',
                  label: t('dataspace.transfers.stateFilterSectionLabel'),
                  value: filter,
                  onChange: (v) => changeFilter(v as TransferFilter),
                  options: FILTERS.map((f) => ({
                    value: f,
                    label: t(`dataspace.transfers.filters.${f}`),
                  })),
                },
              ]}
            />
          </div>

          <EntityTable<ApiTransfer>
            rowKey={(r) => r.id}
            rows={rows}
            isLoading={isLoading}
            loadingState={<PageLoader />}
            emptyState={
              <EmptyState
                icon={ArrowLeftRight}
                title={
                  filtered
                    ? t('dataspace.transfers.noTransfersMatch')
                    : t('dataspace.transfers.noTransfersYet')
                }
                description={
                  filtered
                    ? t('dataspace.transfers.adjustFilterDesc')
                    : t('dataspace.transfers.noTransfersYetDesc')
                }
              />
            }
            columns={
              [
                {
                  key: 'publication',
                  header: t('dataspace.transfers.publicationColumnHeader'),
                  widthClass: 'w-[22%]',
                  mobilePrimary: true,
                  render: (r) => (
                    <span className="text-sm font-medium text-fg truncate block">
                      {r.publication.product_name}
                    </span>
                  ),
                },
                {
                  key: 'consumer',
                  header: t('dataspace.transfers.consumerColumnHeader'),
                  widthClass: 'w-[24%]',
                  render: (r) => (
                    <div className="min-w-0">
                      <p className="text-sm text-fg truncate">
                        {r.consumer_name ||
                          t('dataspace.receivedRequests.unnamedRequester')}
                      </p>
                      <p
                        className="text-xs text-gray-500 font-mono mt-0.5 truncate"
                        title={r.consumer_did}
                      >
                        {r.consumer_did}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'state',
                  header: t('dataspace.transfers.stateColumnHeader'),
                  widthClass: 'w-[20%]',
                  render: (r) => {
                    const errorKey = transferErrorKey(r.error_code);
                    return (
                      <div className="min-w-0">
                        <TransferStateBadge state={r.state} />
                        {errorKey && (
                          <p className="text-xs text-red-700 mt-1">
                            {t(errorKey, { code: r.error_code })}
                          </p>
                        )}
                      </div>
                    );
                  },
                },
                {
                  key: 'size',
                  header: t('dataspace.transfers.sizeColumnHeader'),
                  widthClass: 'w-[10%]',
                  render: (r) => (
                    <span className="text-sm text-gray-700">
                      {r.bytes_transferred !== null
                        ? formatBytes(r.bytes_transferred, i18n.language)
                        : '—'}
                    </span>
                  ),
                },
                {
                  key: 'target',
                  header: t('dataspace.transfers.targetColumnHeader'),
                  widthClass: 'w-[12%]',
                  render: (r) => (
                    <div className="min-w-0">
                      <p className="text-sm text-gray-700 truncate">
                        {r.target_host ?? '—'}
                      </p>
                      <p className="text-xs text-gray-500">{r.data_plane}</p>
                    </div>
                  ),
                },
                {
                  key: 'when',
                  header: t('dataspace.transfers.whenColumnHeader'),
                  widthClass: 'w-[12%]',
                  render: (r) => (
                    <div className="text-sm text-gray-500">
                      <p>{formatDateTime(r.created_at, dateLocale)}</p>
                      {r.completed_at && (
                        <p className="text-xs">
                          {t('dataspace.transfers.completedAt', {
                            date: formatDateTime(r.completed_at, dateLocale),
                          })}
                        </p>
                      )}
                    </div>
                  ),
                },
              ] satisfies Column<ApiTransfer>[]
            }
          />

          <Pagination
            currentPage={page}
            totalItems={data?.count ?? 0}
            pageSize={TRANSFERS_PAGE_SIZE}
            onPageChange={setPage}
            isLoading={isFetching}
          />
        </>
      )}
    </div>
  );
}
