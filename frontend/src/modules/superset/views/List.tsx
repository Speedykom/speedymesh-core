import { useTranslation } from 'react-i18next';
import { useGetDashboardsQuery } from '../superset';
import { useEffect, useState, useMemo } from 'react';
import { ListDashboardCard } from './list/ListDashboardCard';
import getConfig from 'next/config';
import { useSearch } from '@/common/contexts/SearchContext';
import { useDebounce } from 'use-debounce';
import PageHeading from '@/common/components/ui/PageHeading';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { StarIcon as StarOutline } from '@heroicons/react/24/outline';
import { LayoutDashboard, Search, X } from 'lucide-react';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

type StatusFilter = 'all' | 'published' | 'draft';
type SortOption = 'default' | 'title_asc' | 'title_desc';

const EnabledDashboardList = () => {
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();
  const { searchQuery } = useSearch();
  const [debouncedSearch] = useDebounce(searchQuery, 500);
  const { data, isFetching } = useGetDashboardsQuery(debouncedSearch);

  const [, setCurrentPage] = useState(1);
  const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);
  const [favoriteStatuses, setFavoriteStatuses] = useState<
    Record<string, boolean>
  >({});
  const [localSearch, setLocalSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('default');

  const updateFavoriteStatus = (dashboardId: string, isFavorite: boolean) =>
    setFavoriteStatuses((prev) => ({ ...prev, [dashboardId]: isFavorite }));

  useEffect(() => {
    if (searchQuery !== undefined) setCurrentPage(1);
  }, [searchQuery]);

  const filteredDashboards = useMemo(() => {
    if (!data?.result) return [];
    let results: any[] = [...data.result];

    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      results = results.filter((d) =>
        d.dashboard_title?.toLowerCase().includes(q)
      );
    }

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
  }, [
    data?.result,
    localSearch,
    statusFilter,
    showOnlyFavorites,
    favoriteStatuses,
    sortBy,
  ]);

  const hasActiveFilters =
    !!localSearch ||
    statusFilter !== 'all' ||
    showOnlyFavorites ||
    sortBy !== 'default';

  const clearAll = () => {
    setLocalSearch('');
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
        <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('dashboardFeature.searchPlaceholder')}
            className="w-full h-[41px] pl-10 pr-8 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
          />
          {localSearch && (
            <button
              onClick={() => setLocalSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-gray-100"
            >
              <X className="h-3 w-3 text-gray-400" />
            </button>
          )}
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
              : localSearch
                ? t('dashboardFeature.noSearchResults', { query: localSearch })
                : t('dashboardFeature.noDashboardsFound')
          }
          description={
            showOnlyFavorites
              ? t('dashboardFeature.noFavoriteDashboardsDescription')
              : localSearch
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
