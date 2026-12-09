import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import Button from '@/common/components/ui/Button';
import { ErrorState } from '@/common/components/ui/ErrorState';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Pagination, {
  DEFAULT_PAGE_SIZE,
} from '@/common/components/ui/Pagination';
import { useListActivityQuery } from '../dataspace-api';
import {
  activityErrorKey,
  activityFilterKey,
  activityLabel,
  toActivityFeedItems,
  type ActivityFilters,
  type ApiActivityRow,
} from '../activity';
import { ACTIVITY_EVENT_META } from './activityEventMeta';
import { DataspaceActivityDetail } from './DataspaceActivityDetail';

// As many events a page as the audit trail shows.
export const ACTIVITY_PAGE_SIZE = DEFAULT_PAGE_SIZE;

const CARD = 'bg-white border border-border rounded-lg p-6';

// The activity matching `filters`, newest first, a page at a time.
export function DataspaceActivityFeed({
  filters,
  emptyState,
}: {
  filters: ActivityFilters;
  emptyState: ReactNode;
}) {
  const { t } = useTranslation();
  const filterKey = activityFilterKey(filters);
  const [paging, setPaging] = useState<{ key: string; page: number }>({
    key: filterKey,
    page: 1,
  });
  // New filters start again from the first, newest page.
  const page = paging.key === filterKey ? paging.page : 1;
  const {
    data: lastData,
    currentData,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useListActivityQuery({ ...filters, page, pageSize: ACTIVITY_PAGE_SIZE });
  // After a failed request, only rows of these filters and this page are shown.
  const data = isError ? currentData : lastData;
  const [opened, setOpened] = useState<ApiActivityRow | null>(null);

  if (isError && !data) {
    return (
      <div className={CARD}>
        <ErrorState
          title={t('dataspace.audit.errors.title')}
          description={t(activityErrorKey(error))}
          onRetry={() => refetch()}
          retryLabel={t('dataspace.audit.retry')}
        />
      </div>
    );
  }

  if (!isLoading && !isError && data && data.items.length === 0)
    return <>{emptyState}</>;

  return (
    <div className={CARD}>
      <ActivityFeed
        activities={toActivityFeedItems(data?.items ?? [], t)}
        isLoading={isLoading || !data}
        noActivityLabel={t('dataspace.audit.noActivity')}
        eventLabel={(type) => activityLabel(type, t)}
        eventMeta={ACTIVITY_EVENT_META}
        groupByDay
        onSelect={(item) =>
          setOpened(data?.items.find((row) => row.id === item.id) ?? null)
        }
      />
      {data && isError && (
        <div className="mt-6 flex flex-col items-center gap-3">
          <InlineAlert variant="error" message={t(activityErrorKey(error))} />
          <Button variant="neutral" onClick={() => refetch()}>
            {t('dataspace.audit.retry')}
          </Button>
        </div>
      )}
      {data && (
        <Pagination
          // The page the backend served: a page past the end comes back as the last.
          currentPage={data.page}
          totalItems={data.count}
          pageSize={ACTIVITY_PAGE_SIZE}
          isLoading={isFetching}
          onPageChange={(next) => setPaging({ key: filterKey, page: next })}
          className="-mx-6 -mb-6 mt-6 border-t border-hairline px-6 py-4"
        />
      )}
      <DataspaceActivityDetail row={opened} onClose={() => setOpened(null)} />
    </div>
  );
}
