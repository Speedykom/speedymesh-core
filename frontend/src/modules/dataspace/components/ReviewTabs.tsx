import { useTranslation } from 'react-i18next';
import { Inbox } from 'lucide-react';
import Tabs from '@/common/components/ui/Tabs';
import EntityTable, { Column } from '@/common/components/ui/EntityTable';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import Pagination from '@/common/components/ui/Pagination';
import { REVIEW_HISTORY_PAGE_SIZE } from '../dataspace-approvals';
import type { ReviewHistoryPage } from '../interface';
import { QueueLoadError } from '../review-decision';
import {
  DEFAULT_HISTORY_FILTER,
  useEmptyState,
  useServedPage,
  useStatusFilterSection,
  type ReviewStage,
  type useReviewTabsState,
} from '../review-history';

// What a review screen's two history queries give this component: the
// RTK Query result fields it reads.
interface ReviewQueryResult<Item> {
  data?: ReviewHistoryPage<Item>;
  currentData?: ReviewHistoryPage<Item>;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error?: unknown;
  refetch: () => unknown;
}

interface ReviewTabsProps<Item> {
  stage: ReviewStage;
  state: ReturnType<typeof useReviewTabsState>;
  // Always loaded, so its tab can show how many are waiting.
  waitingQuery: ReviewQueryResult<Item>;
  // Loaded once the History tab is opened.
  historyQuery: ReviewQueryResult<Item>;
  // The Waiting tab leaves out the column keyed 'status': every row there
  // is in the same one.
  columns: Column<Item>[];
  rowKey: (row: Item) => string;
  searchPlaceholder: string;
}

// The two tabs of a review screen: "Waiting for review", what the reviewer can
// decide, opened by default and counted; "History", what is no longer
// waiting, with search, the status filter and its counts. Both are pages of
// the stage's history endpoint, and a decision refetches both.
export function ReviewTabs<Item>({
  stage,
  state,
  waitingQuery,
  historyQuery,
  columns,
  rowKey,
  searchPlaceholder,
}: ReviewTabsProps<Item>) {
  const { t } = useTranslation();
  const { tab, setTab, waiting, history } = state;
  useServedPage(waitingQuery.currentData?.page, waiting.page, waiting.setPage);
  useServedPage(historyQuery.currentData?.page, history.page, history.setPage);
  const filterSection = useStatusFilterSection(
    stage,
    history.filter,
    history.setFilter,
    // The current search's counts only: while a new search loads, or if it
    // fails, the previous one's numbers would be wrong.
    historyQuery.currentData?.statusCounts
  );
  const empty = useEmptyState(stage, tab, history.filter);

  const active = tab === 'waiting' ? waitingQuery : historyQuery;
  const page = tab === 'waiting' ? waiting : history;
  // The rows of the tab and filter on screen, never the previous one's while
  // the new one loads.
  const rows = active.currentData?.items ?? [];
  const shownColumns =
    tab === 'waiting'
      ? columns.filter((column) => column.key !== 'status')
      : columns;
  const idBase = `${stage}-review`;

  return (
    <>
      <Tabs
        idBase={idBase}
        className="mb-0"
        activeKey={tab}
        onChange={setTab}
        tabs={[
          {
            key: 'waiting',
            label: t('dataspace.review.history.tabs.waiting'),
            count: waitingQuery.data?.count,
          },
          { key: 'history', label: t('dataspace.review.history.tabs.history') },
        ]}
      />

      <div
        role="tabpanel"
        id={`${idBase}-panel-${tab}`}
        aria-labelledby={`${idBase}-tab-${tab}`}
        className="flex flex-col gap-6"
      >
        {active.isError ? (
          <QueueLoadError
            error={active.error}
            onRetry={() => void active.refetch()}
            isRetrying={active.isFetching}
          />
        ) : (
          <>
            {tab === 'history' && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <SearchInput
                  value={history.search}
                  onChange={history.setSearch}
                  placeholder={searchPlaceholder}
                  className="flex-1"
                />
                <FilterPanel
                  className="w-full sm:w-auto"
                  label={t('dataspace.review.history.filtersLabel')}
                  clearLabel={t('dataspace.review.history.clearFilter')}
                  activeCount={
                    history.filter !== DEFAULT_HISTORY_FILTER ? 1 : 0
                  }
                  onClear={() => history.setFilter(DEFAULT_HISTORY_FILTER)}
                  sections={[filterSection]}
                />
              </div>
            )}

            <EntityTable<Item>
              columns={shownColumns}
              rows={rows}
              rowKey={rowKey}
              minWidthClass="min-w-[1120px]"
              isLoading={
                active.isLoading || (active.isFetching && !active.currentData)
              }
              loadingState={
                <div className="flex items-center justify-center py-12">
                  <PageLoader />
                </div>
              }
              emptyState={
                tab === 'history' && history.hasSearch ? (
                  <EmptyState
                    icon={Inbox}
                    title={t('dataspace.review.noSearchResults.title')}
                    description={t(
                      'dataspace.review.noSearchResults.description'
                    )}
                  />
                ) : (
                  <EmptyState
                    icon={Inbox}
                    title={empty.title}
                    description={empty.description}
                  />
                )
              }
            />

            <Pagination
              currentPage={page.page}
              totalItems={active.currentData?.count ?? 0}
              pageSize={REVIEW_HISTORY_PAGE_SIZE}
              onPageChange={page.setPage}
              isLoading={active.isFetching}
            />
          </>
        )}
      </div>
    </>
  );
}
