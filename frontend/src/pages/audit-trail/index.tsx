import React from 'react';
import { Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import Pagination, {
  DEFAULT_PAGE_SIZE,
} from '@/common/components/ui/Pagination';
import PageHeading from '@/common/components/ui/PageHeading';
import { SearchInput } from '@/common/components/ui/SearchInput';
import {
  useGetAuditLogsQuery,
  useGetAuditLogStatsQuery,
  type AuditLogRow,
} from '@/common/redux/auditLogApi';
import AuditActivityChart from '@/modules/audit-trail/AuditActivityChart';
import AuditEventDetail from '@/modules/audit-trail/AuditEventDetail';
import AuditEventList from '@/modules/audit-trail/AuditEventList';
import AuditFilterPanel from '@/modules/audit-trail/AuditFilterPanel';
import AuditStatCards from '@/modules/audit-trail/AuditStatCards';
import ExportCsvButton from '@/modules/audit-trail/ExportCsvButton';
import {
  EMPTY_FILTERS,
  namedBySearch,
  type AuditFilters,
} from '@/modules/audit-trail/filters';

export default function AuditTrailPage() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = React.useState(1);
  // What the page is narrowed to. The list, the stats and the CSV export are
  // all asked for with these, so the cards and the export always match the list.
  const [filters, setFilters] = React.useState<AuditFilters>(EMPTY_FILTERS);
  // A day picked on the activity chart. It narrows the list and the export
  // only: the stats keep the whole range, so the chart still offers every day.
  const [selectedDay, setSelectedDay] = React.useState<string | null>(null);
  // The event opened in the detail view, or null.
  const [openedEvent, setOpenedEvent] = React.useState<AuditLogRow | null>(
    null
  );
  // The backend stores event codes; the words the page shows for them are
  // translated here. So the search also names the event types and categories
  // whose title or name holds the text ("data product", "published").
  const searchedFilters = React.useMemo(
    () => {
      const named = namedBySearch(filters.search, t);
      return Object.keys(named).length ? { ...filters, ...named } : filters;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t changes with the language
    [filters, t, i18n.language]
  );
  const listFilters = React.useMemo(
    () =>
      selectedDay ? { ...searchedFilters, day: selectedDay } : searchedFilters,
    [searchedFilters, selectedDay]
  );

  const { data, isLoading, isError, refetch } = useGetAuditLogsQuery({
    page,
    page_size: DEFAULT_PAGE_SIZE,
    filters: listFilters,
  });
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
  } = useGetAuditLogStatsQuery(searchedFilters);

  // A new search or filter starts the list again from the first page, on
  // every day: the picked day may not be in the new range.
  const handleSearchChange = (value: string) => {
    setFilters((current) => ({ ...current, search: value }));
    setSelectedDay(null);
    setPage(1);
  };

  const handleFiltersChange = (next: AuditFilters) => {
    setFilters(next);
    setSelectedDay(null);
    setPage(1);
  };

  const handleSelectDay = (day: string | null) => {
    setSelectedDay(day);
    setPage(1);
  };

  const rows = data?.results ?? [];

  return (
    <Layout>
      <TopBar />
      <div className="space-y-7">
        <PageHeading
          title={t('auditTrailModule.title')}
          subtitle={t('auditTrailModule.subtitle')}
          action={<ExportCsvButton filters={listFilters} />}
          className="mb-0"
        />
        <AuditStatCards
          stats={stats}
          isLoading={statsLoading}
          isError={statsError}
        />
        {!statsError && (
          <AuditActivityChart
            daily={stats?.daily}
            dateRange={filters.dateRange}
            isLoading={statsLoading}
            selectedDay={selectedDay}
            onSelectDay={handleSelectDay}
          />
        )}
        <div
          className="flex items-center gap-3"
          data-testid="audit-trail-search"
        >
          <SearchInput
            value={filters.search}
            onChange={handleSearchChange}
            placeholder={t(
              'auditTrailModule.searchPlaceholder',
              'Search audit events'
            )}
          />
          <AuditFilterPanel
            filters={filters}
            onChange={handleFiltersChange}
            categoryCounts={statsError ? undefined : stats?.logs_by_category}
          />
        </div>
        <div data-testid="audit-trail-events">
          <AuditEventList
            rows={rows}
            onSelect={setOpenedEvent}
            isLoading={isLoading}
            emptyState={
              // A refused or failed request has no rows either, and must not read
              // as "no events match your filters".
              isError ? (
                <div data-testid="audit-trail-error-state">
                  <ErrorState
                    title={t(
                      'auditTrailModule.loadError',
                      'We could not load the events.'
                    )}
                    onRetry={() => refetch()}
                    retryLabel={t('buttons.retry', 'Retry')}
                  />
                </div>
              ) : (
                <div data-testid="audit-trail-empty-state">
                  <EmptyState
                    variant="flat"
                    icon={Inbox}
                    title={t('auditTrailModule.noEvents')}
                  />
                </div>
              )
            }
            footer={
              <Pagination
                currentPage={page}
                totalItems={data?.count ?? 0}
                pageSize={DEFAULT_PAGE_SIZE}
                onPageChange={setPage}
                className="border-t border-hairline px-6 py-4"
              />
            }
          />
        </div>
      </div>
      <AuditEventDetail
        row={openedEvent}
        onClose={() => setOpenedEvent(null)}
      />
    </Layout>
  );
}
