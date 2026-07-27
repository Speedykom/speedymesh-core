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
import {
  LayoutDashboard,
  Search,
  ArrowUpDown,
  ChevronDown,
} from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';

type StatusFilter = 'all' | 'published' | 'draft';
type SortOption = 'default' | 'title_asc' | 'title_desc';

export const DashboardList = () => {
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
  const [sortOpen, setSortOpen] = useState(false);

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

  const hasNoDataAtAll =
    !isFetching && !data?.result?.length && !debouncedSearch;

  const clearAll = () => {
    setLocalSearch('');
    setStatusFilter('all');
    setShowOnlyFavorites(false);
    setSortBy('default');
  };

  const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: t('dashboardFeature.filterAll') },
    { value: 'published', label: t('dashboardFeature.filterPublished') },
    { value: 'draft', label: t('dashboardFeature.filterDraft') },
  ];

  const SORT_OPTIONS: { value: SortOption; label: string }[] = [
    { value: 'default', label: t('dashboardFeature.sortDefault') },
    { value: 'title_asc', label: t('dashboardFeature.sortTitleAsc') },
    { value: 'title_desc', label: t('dashboardFeature.sortTitleDesc') },
  ];

  const currentSort = SORT_OPTIONS.find((s) => s.value === sortBy)!;
  const isEmpty = filteredDashboards.length === 0 && !isFetching;

  if (hasNoDataAtAll) {
    return (
      <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
        <PageHeading
          title={t('topbar.supersetDashboards')}
          subtitle={t('dashboardFeature.pageSubtitle')}
          className="mb-0"
        />
        <EmptyState
          icon={LayoutDashboard}
          title={t('dashboardFeature.noDashboardsFound')}
          description={t('dashboardFeature.noDashboardsDescription')}
          action={
            <button
              onClick={() =>
                window.open(
                  `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/dashboard/new`,
                  '_blank'
                )
              }
              className="flex items-center gap-2 h-[46px] px-6 bg-teal-600 hover:bg-teal-700 text-white text-[14px] rounded-[10px] transition-colors"
            >
              <LayoutDashboard className="w-[18px] h-[18px]" />
              {t('dashboardFeature.createDashboardBtn')}
            </button>
          }
        />
      </div>
    );
  }

  return (
    <div className="min-h-full px-8 py-6">
      {/* ── Header ── */}
      <PageHeading
        title={t('topbar.supersetDashboards')}
        subtitle={t('dashboardFeature.pageSubtitle')}
        className="mb-0 flex-wrap"
        action={
          <button
            onClick={() =>
              window.open(
                `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/dashboard/new`,
                '_blank'
              )
            }
            className="flex items-center gap-2 h-[40px] px-5 bg-teal-600 hover:bg-teal-700 text-white text-[14px] rounded-[10px] transition-colors whitespace-nowrap"
          >
            <LayoutDashboard className="w-[18px] h-[18px]" />
            {t('dashboardFeature.createDashboardBtn')}
          </button>
        }
      />

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        {/* Search input */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('dashboardFeature.searchPlaceholder')}
            className="w-full h-[41px] pl-10 pr-4 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors"
          />
        </div>

        {/* Status tabs */}
        <div className="flex items-center gap-1 bg-gray-100 rounded-[10px] p-1">
          {STATUS_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => setStatusFilter(value)}
              className={`px-3 py-1.5 rounded-[8px] text-[14px] font-medium transition-colors ${
                statusFilter === value
                  ? 'bg-white text-[#1f2937] shadow-sm'
                  : 'text-[#717171] hover:text-[#0B0B0B]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Favorites toggle */}
        <button
          onClick={() => setShowOnlyFavorites(!showOnlyFavorites)}
          className={`inline-flex items-center gap-2 h-[41px] px-4 rounded-[10px] text-[14px] font-medium transition-colors focus:outline-none ${
            showOnlyFavorites
              ? 'bg-yellow-50 text-yellow-700 border border-yellow-200'
              : 'bg-white text-[#1f2937] border border-[#e5e7eb] hover:bg-gray-50'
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

        {/* Sort dropdown */}
        <div
          className="relative"
          tabIndex={-1}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node))
              setSortOpen(false);
          }}
        >
          <button
            onClick={() => setSortOpen(!sortOpen)}
            className="inline-flex items-center gap-2 h-[41px] px-4 rounded-[10px] bg-white border border-[#e5e7eb] text-[14px] text-[#1f2937] hover:bg-gray-50 transition-colors"
          >
            <ArrowUpDown className="w-[18px] h-[18px] text-[#9ca3af]" />
            {currentSort.label}
            <ChevronDown
              className={`h-3 w-3 text-[#9ca3af] transition-transform ${
                sortOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {sortOpen && (
            <div className="absolute right-0 mt-1 w-48 bg-white rounded-[10px] shadow-lg border border-[#e5e7eb] py-1 z-10">
              {SORT_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => {
                    setSortBy(value);
                    setSortOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-[14px] hover:bg-gray-50 ${
                    sortBy === value
                      ? 'text-[#56a09a] font-medium'
                      : 'text-[#1f2937]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Result count + clear */}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-gray-400">
            {t('dashboardFeature.resultsCount', {
              count: filteredDashboards.length,
            })}
          </span>
          {hasActiveFilters && (
            <button
              onClick={clearAll}
              className="text-[14px] text-[#56a09a] hover:underline"
            >
              {t('dashboardFeature.clearFilters')}
            </button>
          )}
        </div>
      </div>

      {/* ── Content ── */}
      {isEmpty ? (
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
