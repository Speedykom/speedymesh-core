import { useTranslation } from 'react-i18next';
import { useGetDashboardsQuery } from '../superset';
import { useEffect, useState, useMemo } from 'react';
import { ListDashboardCard } from './list/ListDashboardCard';
import getConfig from 'next/config';
import { useSearch } from '@/common/contexts/SearchContext';
import { useDebounce } from 'use-debounce';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { StarIcon as StarOutline } from '@heroicons/react/24/outline';
import {
  LayoutDashboard,
  Search,
  X,
  ArrowUpDown,
  ChevronDown,
} from 'lucide-react';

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

  const hasRawData = (data?.result?.length ?? 0) > 0;
  const hasNoDataAtAll = !isFetching && !hasRawData;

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
        <div>
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {t('topbar.supersetDashboards')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('dashboardFeature.pageSubtitle')}
          </p>
        </div>
        <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
          <div className="flex flex-col items-center text-center w-[437px]">
            <div className="w-24 h-24 bg-teal-50 rounded-[16px] flex items-center justify-center mb-8">
              <LayoutDashboard className="w-12 h-12 text-teal-600" />
            </div>
            <h3
              className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
              style={{ letterSpacing: '-0.6px' }}
            >
              {t('dashboardFeature.noDashboardsFound')}
            </h3>
            <p className="text-[15px] text-[#6b7280] leading-6 mb-8">
              {t('dashboardFeature.noDashboardsDescription')}
            </p>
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
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
      {/* ── Header ── */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {t('topbar.supersetDashboards')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('dashboardFeature.pageSubtitle')}
          </p>
        </div>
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
      </div>

      {/* ── Filter bar ── */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search input */}
        <div className="relative flex-1 min-w-[200px] max-w-[320px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('dashboardFeature.searchPlaceholder')}
            className="w-full h-10 pl-9 pr-8 rounded-xl border border-gray-200 bg-white text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 transition-colors"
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

        {/* Status tabs */}
        <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1">
          {STATUS_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              onClick={() => setStatusFilter(value)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                statusFilter === value
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Favorites toggle */}
        <button
          onClick={() => setShowOnlyFavorites(!showOnlyFavorites)}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 focus:outline-none ${
            showOnlyFavorites
              ? 'bg-yellow-50 text-yellow-700 border-2 border-yellow-200'
              : 'bg-white text-gray-600 border-2 border-gray-200 hover:bg-gray-50'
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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <ArrowUpDown className="h-4 w-4 text-gray-400" />
            {currentSort.label}
            <ChevronDown
              className={`h-3 w-3 text-gray-400 transition-transform ${
                sortOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {sortOpen && (
            <div className="absolute right-0 mt-1 w-48 bg-white rounded-xl shadow-lg border border-gray-100 py-1 z-10">
              {SORT_OPTIONS.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => {
                    setSortBy(value);
                    setSortOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${
                    sortBy === value
                      ? 'text-teal-600 font-semibold'
                      : 'text-gray-700'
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
              className="text-sm text-teal-600 hover:underline"
            >
              {t('dashboardFeature.clearFilters')}
            </button>
          )}
        </div>
      </div>

      {/* ── Content ── */}
      {isEmpty ? (
        <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
          <div className="flex flex-col items-center text-center w-[437px]">
            <div className="w-24 h-24 bg-teal-50 rounded-[16px] flex items-center justify-center mb-8">
              <LayoutDashboard className="w-12 h-12 text-teal-600" />
            </div>
            <h3
              className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
              style={{ letterSpacing: '-0.6px' }}
            >
              {showOnlyFavorites
                ? t('dashboardFeature.noFavoriteDashboardsFound')
                : localSearch
                  ? t('dashboardFeature.noSearchResults', {
                      query: localSearch,
                    })
                  : t('dashboardFeature.noDashboardsFound')}
            </h3>
            <p className="text-[15px] text-[#6b7280] leading-6 mb-8">
              {t('dashboardFeature.noDashboardsDescription')}
            </p>
            {hasActiveFilters ? (
              <button
                onClick={clearAll}
                className="flex items-center gap-2 h-[46px] px-6 bg-teal-600 hover:bg-teal-700 text-white text-[14px] rounded-[10px] transition-colors"
              >
                {t('dashboardFeature.clearFilters')}
              </button>
            ) : (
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
            )}
          </div>
        </div>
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
