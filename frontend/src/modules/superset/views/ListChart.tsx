'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import getConfig from 'next/config';
import { useTranslation } from 'react-i18next';
import DatePicker from 'react-datepicker';
import { fr } from 'date-fns/locale';
import { Calendar, ChevronDown } from 'lucide-react';
import { Button } from '@tremor/react';

import 'react-datepicker/dist/react-datepicker.css';

import { useGetChartsQuery } from '../superset';
import { useSearch } from '@/common/context/SearchContext';

type ChartItem = {
  id: number;
  slice_url?: string;
  slice_name: string;
  viz_type: string;
  datasource_name_text: string;
  created_by: { first_name: string; last_name: string };
  created_on_delta_humanized: string;
  changed_by: { first_name: string; last_name: string };
  changed_on_delta_humanized: string;
  changed_on_dttm: number;
  created_on_dttm?: number;
  description?: string;
  thumbnail_url?: string;
  dashboards?: Array<{ id: number; dashboard_title: string }>;
  edit_url?: string;
  tags?: Array<{ id: number; name: string; type: string }>;
};

interface ChartListProps {
  filterByDagId?: string;
}

const ChartList = ({ filterByDagId = '' }: ChartListProps) => {
  const { t, i18n } = useTranslation();
  const currentLanguage = i18n.language || 'en';
  const { searchQuery } = useSearch();
  const { data } = useGetChartsQuery(searchQuery);
  const { publicRuntimeConfig } = getConfig();

  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  const finalCharts = useMemo((): { result: ChartItem[] } => {
    if (!data?.result) return { result: [] };

    let charts: ChartItem[] = data.result as unknown as ChartItem[];

    if (filterByDagId) {
      charts = charts.filter((element: ChartItem) => {
        const datasource = element.datasource_name_text || '';
        const [, extractedDagId] = datasource.split('druid.') || [];
        return extractedDagId === filterByDagId;
      });
    }

    if (startDate && endDate) {
      charts = charts.filter((chart: ChartItem) => {
        const chartDate = new Date(chart.changed_on_dttm);
        return chartDate >= startDate && chartDate <= endDate;
      });
    }

    return { result: charts };
  }, [data, filterByDagId, startDate, endDate]);

  const translateTimeDelta = (timeDelta: string): string => {
    const parts = timeDelta.split(' ');
    if (parts.length === 3) {
      const [value, unit] = parts;
      const singularUnit = unit.endsWith('s') ? unit.slice(0, -1) : unit;
      const key = `supersetcharts.${singularUnit}ago`;
      return t(key, { value });
    }
    return timeDelta;
  };

  const formatDateRange = () => {
    if (!startDate && !endDate) return t('charts.selectDateRange');
    if (startDate && endDate) {
      return `${startDate.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })} - ${endDate.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      })}`;
    }
    if (startDate) {
      return t('charts.fromDate', {
        date: startDate.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        }),
      });
    }
    return t('charts.selectDateRange');
  };

  const clearDateFilter = () => {
    setStartDate(null);
    setEndDate(null);
  };

  const ChartPlaceholder = () => (
    <div className="w-full h-full bg-gray-50 rounded-lg flex items-center justify-center relative overflow-hidden">
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 200 120"
        className="absolute inset-0"
      >
        <defs>
          <linearGradient id="gradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <path
          d="M20,80 Q40,50 60,60 T100,55 T140,65 T180,45"
          stroke="#3b82f6"
          strokeWidth="2"
          fill="none"
        />
        <path
          d="M20,80 Q40,50 60,60 T100,55 T140,65 T180,45 L180,100 L20,100 Z"
          fill="url(#gradient)"
        />
      </svg>
      <div className="absolute bottom-2 left-2 right-2 flex justify-between text-xs text-gray-400">
        <span>2016</span>
        <span>2018</span>
        <span>2020</span>
        <span>2022</span>
      </div>
    </div>
  );

  const chartsExist = finalCharts?.result?.length > 0;

  return (
    <div className="p-4 md:p-6 min-h-screen">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6">
        <nav className="mb-5 md:mb-0">
          <p className="text-gray-600 mt-1 text-base md:text-xl">
            {t('charts.chartsAvailable', {
              count: finalCharts?.result?.length || 0,
            })}
          </p>
        </nav>
        {!filterByDagId && (
          <Button
            className="bg-primary border-0 h-10 w-full md:w-auto"
            onClick={() => {
              window.open(
                `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/chart/list`,
                '_blank'
              );
            }}
          >
            {t('charts.createChartBtn')}
          </Button>
        )}
      </div>

      <div className="flex justify-end mb-6">
        <div className="relative w-full sm:w-auto">
          <button
            className="bg-white rounded-2xl shadow-sm border border-gray-200 px-4 py-3 flex items-center gap-3 hover:shadow-md transition-shadow duration-200 w-full sm:w-auto"
            onClick={() => setIsDatePickerOpen(!isDatePickerOpen)}
          >
            <div className="w-12 h-12 bg-teal-100 rounded-2xl flex items-center justify-center flex-shrink-0">
              <Calendar className="w-6 h-6 text-teal-600" />
            </div>
            <div className="text-left flex-1 min-w-0">
              <div className="text-gray-700 font-medium text-sm">
                {t('charts.filterPeriod')}
              </div>
              <div className="text-gray-500 text-sm truncate sm:whitespace-normal">
                {formatDateRange()}
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-gray-400 ml-2 transition-transform flex-shrink-0 ${
                isDatePickerOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
          {isDatePickerOpen && (
            <div className="absolute top-full right-0 mt-2 bg-white rounded-lg shadow-lg border border-gray-200 p-4 z-50 w-full sm:min-w-[300px] sm:w-auto">
              <div className="flex flex-col gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('charts.startDate')}
                  </label>
                  <DatePicker
                    selected={startDate}
                    onChange={(date) => setStartDate(date)}
                    selectsStart
                    startDate={startDate}
                    endDate={endDate}
                    placeholderText={t('charts.selectStartDate')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-500"
                    dateFormat="dd/MM/yyyy"
                    locale={currentLanguage === 'fr' ? fr : undefined}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    {t('charts.endDate')}
                  </label>
                  <DatePicker
                    selected={endDate}
                    onChange={(date) => setEndDate(date)}
                    selectsEnd
                    startDate={startDate}
                    endDate={endDate}
                    minDate={startDate ?? undefined}
                    placeholderText={t('charts.selectEndDate')}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-500"
                    dateFormat="dd/MM/yyyy"
                    locale={currentLanguage === 'fr' ? fr : undefined}
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={clearDateFilter}
                    className="flex-1 px-3 py-2 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50"
                  >
                    {t('charts.clear')}
                  </button>
                  <button
                    onClick={() => setIsDatePickerOpen(false)}
                    className="flex-1 px-3 py-2 text-sm bg-teal-600 text-white rounded-md hover:bg-teal-700"
                  >
                    {t('charts.apply')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {!chartsExist ? (
        <div className="text-center p-12 bg-white rounded-lg shadow-sm">
          <div className="text-6xl mb-4">📊</div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            {startDate && endDate
              ? t('charts.noChartsDateRange')
              : filterByDagId
                ? t('charts.noChartsForDag')
                : ''}
          </h3>
          <p className="text-gray-600">
            {startDate && endDate
              ? t('charts.tryAdjustingDateRange')
              : filterByDagId
                ? t('charts.noChartsForDagId', { dagId: filterByDagId })
                : t('charts.noChartsAvailable')}
          </p>
          {startDate && endDate && (
            <button
              onClick={clearDateFilter}
              className="mt-4 px-4 py-2 bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              {t('charts.clearDateFilter')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {finalCharts.result.map((item: ChartItem) => {
            const thumbnailUrl = `${process.env.NEXT_PUBLIC_SUPERSET_URL}${item.thumbnail_url}`;
            const chartUrl = `${process.env.NEXT_PUBLIC_SUPERSET_URL}${item.slice_url || '#'}`;

            return (
              <div
                key={item.id}
                className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden hover:shadow-md"
              >
                <div className="flex flex-col sm:flex-row">
                  <div className="w-full sm:w-1/2 p-4 flex items-center justify-center min-h-[12rem] relative">
                    {item.thumbnail_url ? (
                      <>
                        <img
                          src={thumbnailUrl}
                          alt={item.slice_name}
                          className="w-full h-full object-cover rounded-lg bg-gray-100"
                          onError={(e) => {
                            const target = e.currentTarget;
                            target.style.display = 'none';
                            const fallback =
                              target.nextElementSibling as HTMLElement;
                            if (fallback) fallback.classList.remove('hidden');
                          }}
                        />
                        <div className="hidden w-full h-full">
                          <ChartPlaceholder />
                        </div>
                      </>
                    ) : (
                      <ChartPlaceholder />
                    )}
                  </div>

                  <div className="w-full sm:w-1/2 p-4 flex flex-col justify-between">
                    <div className="mb-3">
                      <h3
                        className="text-lg font-semibold text-gray-900 truncate"
                        title={item.slice_name}
                      >
                        {item.slice_name}
                      </h3>
                    </div>

                    <div className="mb-4 flex-1">
                      {item.description ? (
                        <p className="text-sm text-gray-600 line-clamp-3">
                          {item.description}
                        </p>
                      ) : (
                        <div className="space-y-2">
                          <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-full font-medium">
                            {item.viz_type.replace('_', ' ')}
                          </span>
                          <p
                            className="text-sm text-gray-500 truncate"
                            title={item.datasource_name_text}
                          >
                            {(item.datasource_name_text || '').replace(
                              /^druid\./,
                              ''
                            )}
                          </p>

                          <p className="text-xs text-gray-400">
                            {item.created_by?.first_name}{' '}
                            {item.created_by?.last_name} •{' '}
                            {translateTimeDelta(
                              item.created_on_delta_humanized
                            )}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-auto">
                      <Link
                        href={chartUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block w-full"
                      >
                        <Button className="w-full bg-teal-600 hover:bg-teal-700 text-white py-2 rounded-lg text-sm font-medium">
                          {t('charts.viewDetails')}
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export { ChartList };
