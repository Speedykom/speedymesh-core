import { useTranslation } from 'react-i18next';
import { useGetDashboardsQuery } from '../superset';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ListDashboardCard } from './list/ListDashboardCard';
import getConfig from 'next/config';
import { SearchInput } from '@/common/components/ui/SearchInput';
import PageHeading from '@/common/components/ui/PageHeading';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { StarIcon as StarOutline } from '@heroicons/react/24/outline';
import { LayoutDashboard } from 'lucide-react';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

type StatusFilter = 'all' | 'published' | 'draft';
type SortOption = 'default' | 'title_asc' | 'title_desc';

const EnabledDashboardList = () => {
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();
  const [searchQuery, setSearchQuery] = useState('');
  const { data, isFetching } = useGetDashboardsQuery(searchQuery);

  const [, setCurrentPage] = useState(1);
  const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);
  const [favoriteStatuses, setFavoriteStatuses] = useState<
    Record<string, boolean>
  >({});
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');

  // Stable identity: the card lists this callback as an effect dependency, and a
  // fresh function on every render re-runs that effect, which sets state here,
  // which renders again (SPEED-1035).
  const updateFavoriteStatus = useCallback(
    (dashboardId: string, isFavorite: boolean) =>
      setFavoriteStatuses((prev) =>
        prev[dashboardId] === isFavorite
          ? prev
          : { ...prev, [dashboardId]: isFavorite }
      ),
    []
  );

  useEffect(() => {
    if (searchQuery !== undefined) setCurrentPage(1);
  }, [searchQuery]);

  const filteredDashboards = useMemo(() => {
    if (!data?.result) return [];
    let results: any[] = [...data.result];

    if (statusFilter === 'published')
      results = results.filter((d) => d.published);
    else if (statusFilter === 'draft')
      results = results.filter((d) => !d.published);

    if (showOnlyFavorites)
      results = results.filter((d) => favoriteStatuses[d.id]);

    if (sortBy === 'title_asc') {
      results.sort((a, b) =>
        (a.dashboard_title || '').localeCompare(b.dashboard_title || '')
      );
    } else if (sortBy === 'title_desc') {
      results.sort((a, b) =>
        (b.dashboard_title || '').localeCompare(a.dashboard_title || '')
      );
    } else {
      results.sort((a, b) => {
        const af = favoriteStatuses[a.id] || false;
        const bf = favoriteStatuses[b.id] || false;
        return af === bf ? 0 : bf ? 1 : -1;
      });
    }

    return results;
  }, [data?.result, statusFilter, showOnlyFavorites, favoriteStatuses, sortBy]);

  const hasActiveFilters =
    !!searchQuery ||
    statusFilter !== 'all' ||
    showOnlyFavorites ||
    sortBy !== 'default';

  const clearAll = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setShowOnlyFavorites(false);
    setSortBy('default');
  };

  const dashboardCounts = useMemo(() => {
    const all = data?.result ?? [];
    return {
      all: all.length,
      published: all.filter((d: any) => d.published).length,
      draft: all.filter((d: any) => !d.published).length,
    };
  }, [data?.result]);

  const SORT_OPTIONS: { value: SortOption; label: string }[] = [
    { value: 'default', label: t('dashboardFeature.sortDefault') },
    { value: 'title_asc', label: t('dashboardFeature.sortTitleAsc') },
    { value: 'title_desc', label: t('dashboardFeature.sortTitleDesc') },
  ];

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
      {/* ── Header ── */}
      <PageHeading
        title={t('topbar.supersetDashboards')}
        subtitle={t('dashboardFeature.pageSubtitle')}
        className="mb-0 flex-wrap"
      />

      {/* ── Toolbar ── */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <div className="w-full sm:flex-1 sm:min-w-[200px]">
          <SearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('dashboardFeature.searchPlaceholder')}
            debounceMs={0}
            isLoading={isFetching}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <button
            onClick={() =>
              window.open(
                `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/dashboard/new`,
                '_blank'
              )
            }
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 h-[40px] px-5 bg-primary hover:bg-primary-hover text-white text-[14px] rounded-[10px] transition-colors whitespace-nowrap"
          >
            <LayoutDashboard className="w-[18px] h-[18px]" />
            {t('dashboardFeature.createDashboardBtn')}
          </button>

          {/* Favorites toggle */}
          <button
            onClick={() => setShowOnlyFavorites(!showOnlyFavorites)}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 h-[40px] px-4 rounded-[10px] text-[14px] font-medium border transition-colors ${
              showOnlyFavorites
                ? 'bg-yellow-50 text-yellow-700 border-yellow-200'
                : 'bg-white text-[#374151] border-[#e5e7eb] hover:bg-[#f9fafb]'
            }`}
          >
            {showOnlyFavorites ? (
              <StarSolid className="h-4 w-4 text-yellow-500" />
            ) : (
              <StarOutline className="h-4 w-4" />
            )}
            {showOnlyFavorites
              ? t('dashboardFeature.showAll')
              : t('dashboardFeature.favoritesOnly')}
          </button>

          <FilterPanel
            className="flex-1 sm:flex-none"
            activeCount={
              (statusFilter !== 'all' ? 1 : 0) + (sortBy !== 'default' ? 1 : 0)
            }
            onClear={() => {
              setStatusFilter('all');
              setSortBy('default');
            }}
            label={t('adminsManagement.filtersBtn')}
            clearLabel={t('adminsManagement.filterClear')}
            sections={[
              {
                type: 'radio-list',
                label: t('adminsManagement.filterStatus'),
                value: statusFilter,
                onChange: (v) => setStatusFilter(v as StatusFilter),
                options: [
                  {
                    value: 'all',
                    label: t('dashboardFeature.filterAll'),
                    count: dashboardCounts.all,
                    dot: null,
                  },
                  {
                    value: 'published',
                    label: t('dashboardFeature.filterPublished'),
                    count: dashboardCounts.published,
                    dot: '#059669',
                  },
                  {
                    value: 'draft',
                    label: t('dashboardFeature.filterDraft'),
                    count: dashboardCounts.draft,
                    dot: '#9ca3af',
                  },
                ],
              },
              {
                type: 'radio-list',
                label: t('charts.sortLabel') || 'Sort by',
                value: sortBy,
                onChange: (v) => setSortBy(v as SortOption),
                options: SORT_OPTIONS.map(({ value, label }) => ({
                  value,
                  label,
                  dot: null,
                })),
              },
            ]}
          />
        </div>

        {hasActiveFilters && (
          <div className="sm:ml-auto flex items-center gap-3">
            <button
              onClick={clearAll}
              className="text-[14px] text-primary hover:underline"
            >
              {t('dashboardFeature.clearFilters')}
            </button>
          </div>
        )}
      </div>

      {/* ── Content ── */}
      {isFetching ? (
        <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      ) : filteredDashboards.length === 0 ? (
        <EmptyState
          icon={LayoutDashboard}
          title={
            showOnlyFavorites
              ? t('dashboardFeature.noFavoriteDashboardsFound')
              : searchQuery
                ? t('dashboardFeature.noSearchResults', { query: searchQuery })
                : t('dashboardFeature.noDashboardsFound')
          }
          description={
            showOnlyFavorites
              ? t('dashboardFeature.noFavoriteDashboardsDescription')
              : searchQuery
                ? t('dashboardFeature.tryDifferentSearch')
                : t('dashboardFeature.noDashboardsDescription')
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDashboards.map((dashboard: any) => (
            <ListDashboardCard
              key={dashboard.id}
              data={dashboard}
              showOnlyFavorites={showOnlyFavorites}
              onFavoriteStatusChange={updateFavoriteStatus}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const DashboardList = () => (
  <ModuleGate module="dashboards">
    <EnabledDashboardList />
  </ModuleGate>
);
