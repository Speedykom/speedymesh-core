import { useTranslation } from 'react-i18next';
import { useGetDashboardsQuery } from '../superset';
import { useEffect, useState, useMemo } from 'react';
import { ListDashboardCard } from './list/ListDashboardCard';
import { Button } from '@tremor/react';
import getConfig from 'next/config';
import { useSearch } from '@/common/context/SearchContext';
import { useDebounce } from 'use-debounce';
import { RiSearchLine } from 'react-icons/ri';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { StarIcon as StarOutline } from '@heroicons/react/24/outline';

export const DashboardList = () => {
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();

  const { searchQuery } = useSearch();
  const [debouncedSearch] = useDebounce(searchQuery, 500);

  const { data, isFetching } = useGetDashboardsQuery(debouncedSearch);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [currentPage, setCurrentPage] = useState(1);

  const [showOnlyFavorites, setShowOnlyFavorites] = useState(false);

  const [favoriteStatuses, setFavoriteStatuses] = useState<{
    [key: string]: boolean;
  }>({});

  const updateFavoriteStatus = (dashboardId: string, isFavorite: boolean) => {
    setFavoriteStatuses((prev) => ({
      ...prev,
      [dashboardId]: isFavorite,
    }));
  };

  const sortedDashboards = useMemo(() => {
    if (!data?.result) return [];

    if (showOnlyFavorites) {
      return data.result;
    }

    return [...data.result].sort((a, b) => {
      const aIsFavorite = favoriteStatuses[a.id] || false;
      const bIsFavorite = favoriteStatuses[b.id] || false;

      if (aIsFavorite === bIsFavorite) return 0;

      return bIsFavorite ? 1 : -1;
    });
  }, [data?.result, favoriteStatuses, showOnlyFavorites]);

  useEffect(() => {
    if (searchQuery !== undefined) {
      setCurrentPage(1);
    }
  }, [searchQuery]);

  return (
    <div className="p-4 md:p-8 lg:p-10 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 md:mb-8">
        <div className="mb-4 md:mb-0">
          <p className="mt-2 text-gray-600 text-sm md:text-xl">
            {t('dashboardFeature.dashboardListCreatedOnSuperset')}
          </p>
        </div>
        <Button
          className="bg-primary hover:bg-primary/90 text-white font-semibold py-2 px-6 rounded-lg shadow-md transition-all duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary-100   focus:ring-offset-2 w-full md:w-auto"
          onClick={() => {
            window.open(
              `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/dashboard/list`,
              '_blank'
            );
          }}
        >
          {t('dashboardFeature.createDashboardBtn')}
        </Button>
      </div>

      <div className="mb-6 flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowOnlyFavorites(!showOnlyFavorites)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm transition-all duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 ${
              showOnlyFavorites
                ? 'bg-yellow-50 text-yellow-700 border-2 border-yellow-200 hover:bg-yellow-100 focus:ring-yellow-300'
                : 'bg-gray-50 text-gray-600 border-2 border-gray-200 hover:bg-gray-100 focus:ring-gray-300'
            }`}
            aria-pressed={showOnlyFavorites}
            aria-label={
              showOnlyFavorites
                ? t('dashboardFeature.showAllDashboards')
                : t('dashboardFeature.showOnlyFavoritesDashboards')
            }
          >
            {showOnlyFavorites ? (
              <StarSolid className="h-4 w-4 text-yellow-500" />
            ) : (
              <StarOutline className="h-4 w-4" />
            )}
            <span>
              {showOnlyFavorites
                ? t('dashboardFeature.showAll')
                : t('dashboardFeature.favoritesOnly')}
            </span>
          </button>

          {showOnlyFavorites && (
            <div className="text-sm text-gray-500 animate-fade-in">
              {t('dashboardFeature.showingFavoriteDashboardsOnly')}
            </div>
          )}
        </div>

        <div className="flex-1 max-w-md">
          {isFetching && debouncedSearch.length >= 2 ? (
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
              <span>{t('dashboardFeature.searching')}</span>
            </div>
          ) : debouncedSearch.length >= 2 ? (
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <RiSearchLine className="h-4 w-4 text-primary" />
              <span>
                {t('dashboardFeature.searchingFor')}: "
                <span className="font-medium text-primary">
                  {debouncedSearch}
                </span>
                "
              </span>
            </div>
          ) : searchQuery && searchQuery.length === 1 ? (
            <div className="text-xs text-gray-500">
              {t('dashboardFeature.typeAtLeast2Characters')}
            </div>
          ) : (
            <div className="text-sm text-gray-500">
              {t('dashboardFeature.searchDashboardMessage')}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        {sortedDashboards.length === 0 && !isFetching && (
          <div className="col-span-full text-center py-10 text-gray-500">
            <p>
              {showOnlyFavorites
                ? t('dashboardFeature.noFavoriteDashboardsFound')
                : t('dashboardFeature.noDashboardsFound')}
            </p>
          </div>
        )}
        {sortedDashboards.map((dashboard: any) => (
          <ListDashboardCard
            key={dashboard.id}
            data={dashboard as { id: string; dashboard_title: string }}
            showOnlyFavorites={showOnlyFavorites}
            onFavoriteStatusChange={updateFavoriteStatus}
          />
        ))}
      </div>
    </div>
  );
};
