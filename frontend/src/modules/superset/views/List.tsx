import { useTranslation } from 'react-i18next';
import { useGetDashboardsQuery } from '../superset';
import { useState } from 'react';
import { ListDashboardCard } from './list/ListDashboardCard';
import { Button } from '@tremor/react';
import getConfig from 'next/config';

export const DashboardList = () => {
  const { t } = useTranslation();

  const [searchInput, setSearchInput] = useState<string>('');

  let { data } = useGetDashboardsQuery(searchInput);

  const { publicRuntimeConfig } = getConfig();

  return (
    <div className="p-4 md:p-0">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center">
        <nav className="mb-5">
          <div>
            <h2 className="text-2xl md:text-3xl">{t('supersetDashboards')}</h2>
            <p className="mt-2 text-gray-600 text-sm md:text-base">
              {t('dashboardListCreatedOnSuperset')}
            </p>
          </div>
        </nav>
        <Button
          className="bg-primary border-0 h-10 w-full md:w-auto"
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
      <input
        type="text"
        placeholder={t('searchForDashboard')}
        className="w-full border border-gray-300 rounded-md p-2 mb-3 text-sm md:text-base"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />
      <div className="flex flex-wrap -mx-2">
        {data?.result.map((data: any, index: number) => (
          <div
            key={index}
            className="w-full sm:w-1/2 md:w-1/2 lg:w-1/2 xl:w-1/3 px-2 mb-4"
          >
            <ListDashboardCard
              data={data as { id: string; dashboard_title: string }}
            ></ListDashboardCard>
          </div>
        ))}
      </div>
    </div>
  );
};
