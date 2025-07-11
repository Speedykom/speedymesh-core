import { useTranslation } from 'react-i18next';
import { useGetDashboardsQuery } from '../superset';
import { useEffect, useState } from 'react';
import { ListDashboardCard } from './list/ListDashboardCard'; // Ensure this import is correct
import { Button } from '@tremor/react';
import getConfig from 'next/config';
import { useSearch } from '@/common/context/SearchContext';
import { useDebounce } from 'use-debounce';
import { RiSearchLine } from 'react-icons/ri';

export const DashboardList = () => {
  const { t } = useTranslation();
  const { publicRuntimeConfig } = getConfig();

  const { searchQuery } = useSearch();
  const [debouncedSearch] = useDebounce(searchQuery, 500);

  const { data, isFetching } = useGetDashboardsQuery(debouncedSearch);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (searchQuery !== undefined) {
      setCurrentPage(1);
    }
  }, [searchQuery]);

  return (
    <div className="p-4 md:p-8 lg:p-10 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 md:mb-8">
        <div className="mb-4 md:mb-0">
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
            {t('supersetDashboards')}
          </h2>
          <p className="mt-2 text-gray-600 text-sm md:text-base">
            {t('dashboardListCreatedOnSuperset')}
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
          {t('createDashboardBtn')}
        </Button>
      </div>

      <div className="mb-6 flex items-center justify-between">
        {isFetching && debouncedSearch.length >= 2 ? (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
            <span>{t('Searching...')}</span>
          </div>
        ) : debouncedSearch.length >= 2 ? (
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <RiSearchLine className="h-4 w-4 text-primary" />
            <span>
              {t('Searching for')}: "
              <span className="font-medium text-primary">
                {debouncedSearch}
              </span>
              "
            </span>
          </div>
        ) : searchQuery && searchQuery.length === 1 ? (
          <div className="text-xs text-gray-500">
            {t('Type at least 2 characters')}
          </div>
        ) : (
          <div className="text-sm text-gray-500">
            {t('Use the top bar search to find dashboards')}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        {data?.result.length === 0 && !isFetching && (
          <div className="col-span-full text-center py-10 text-gray-500">
            <p>{t('No dashboards found.')}</p>
          </div>
        )}
        {data?.result.map((data: any, index: number) => (
          <ListDashboardCard
            key={index}
            data={data as { id: string; dashboard_title: string }}
          />
        ))}
      </div>
    </div>
  );
};
