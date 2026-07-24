'use client';

import { useState, useMemo } from 'react';
import getConfig from 'next/config';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  BarChart2,
  ExternalLink,
  User2,
  Database,
  TrendingUp,
  PieChart,
  Hash,
  Table2,
  Activity,
  Search,
  X,
  ArrowUpDown,
} from 'lucide-react';

import { useGetChartsQuery } from '../superset';
import { useSearch } from '@/common/contexts/SearchContext';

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

/* ── Chart type helpers ─────────────────────────────────────────── */

type ChartCategory =
  | 'line'
  | 'bar'
  | 'pie'
  | 'number'
  | 'table'
  | 'scatter'
  | 'default';

const getChartCategory = (vizType: string): ChartCategory => {
  if (/line|area|timeseries/.test(vizType)) return 'line';
  if (/bar/.test(vizType)) return 'bar';
  if (/pie|sunburst|treemap|chord|sankey|funnel/.test(vizType)) return 'pie';
  if (/big_number|number/.test(vizType)) return 'number';
  if (/table|pivot|histogram|box_plot/.test(vizType)) return 'table';
  if (/scatter|bubble/.test(vizType)) return 'scatter';
  return 'default';
};

const CHART_STYLES: Record<
  ChartCategory,
  { bg: string; accent: string; Icon: any; label: string }
> = {
  line: {
    bg: 'bg-blue-50',
    accent: '#3b82f6',
    Icon: TrendingUp,
    label: 'Line / Area',
  },
  bar: {
    bg: 'bg-violet-50',
    accent: '#8b5cf6',
    Icon: BarChart2,
    label: 'Bar Chart',
  },
  pie: {
    bg: 'bg-amber-50',
    accent: '#f59e0b',
    Icon: PieChart,
    label: 'Pie / Donut',
  },
  number: {
    bg: 'bg-teal-50',
    accent: '#14b8a6',
    Icon: Hash,
    label: 'Big Number',
  },
  table: { bg: 'bg-slate-50', accent: '#64748b', Icon: Table2, label: 'Table' },
  scatter: {
    bg: 'bg-rose-50',
    accent: '#f43f5e',
    Icon: Activity,
    label: 'Scatter',
  },
  default: {
    bg: 'bg-gray-50',
    accent: '#9ca3af',
    Icon: BarChart2,
    label: 'Chart',
  },
};

const formatVizType = (vizType: string): string =>
  vizType
    .replace(/^echarts_timeseries_/, '')
    .replace(/_v\d+$/, '')
    .replace(/_/g, ' ')
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

/* ── Chart preview ──────────────────────────────────────────────── */

const ChartPreview = ({
  item,
  category,
  accent,
}: {
  item: ChartItem;
  category: ChartCategory;
  accent: string;
}) => {
  const supersetUrl = process.env.NEXT_PUBLIC_SUPERSET_URL;

  if (item.thumbnail_url) {
    return (
      <img
        src={`${supersetUrl}${item.thumbnail_url}`}
        alt={item.slice_name}
        className="w-full h-full object-cover"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    );
  }

  const id = `grad-${item.id}`;

  if (category === 'line') {
    return (
      <svg
        viewBox="0 0 200 80"
        className="w-full h-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.3" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path
          d="M0,60 C30,45 50,25 80,30 S130,50 160,20 S190,10 200,15"
          stroke={accent}
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M0,60 C30,45 50,25 80,30 S130,50 160,20 S190,10 200,15 L200,80 L0,80 Z"
          fill={`url(#${id})`}
        />
      </svg>
    );
  }

  if (category === 'bar') {
    const heights = [55, 35, 70, 45, 60, 40, 65];
    return (
      <svg
        viewBox="0 0 200 80"
        className="w-full h-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.9" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.4" />
          </linearGradient>
        </defs>
        {heights.map((h, i) => (
          <rect
            key={i}
            x={i * 28 + 6}
            y={80 - h}
            width={18}
            height={h}
            rx="3"
            fill={`url(#${id})`}
          />
        ))}
      </svg>
    );
  }

  if (category === 'pie') {
    return (
      <svg
        viewBox="0 0 80 80"
        className="w-full h-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <circle
          cx="40"
          cy="40"
          r="28"
          fill="none"
          stroke={accent}
          strokeWidth="14"
          strokeDasharray="60 114"
          strokeDashoffset="0"
        />
        <circle
          cx="40"
          cy="40"
          r="28"
          fill="none"
          stroke={accent}
          strokeWidth="14"
          strokeDasharray="40 134"
          strokeDashoffset="-60"
          opacity="0.55"
        />
        <circle
          cx="40"
          cy="40"
          r="28"
          fill="none"
          stroke={accent}
          strokeWidth="14"
          strokeDasharray="28 146"
          strokeDashoffset="-100"
          opacity="0.3"
        />
        <circle cx="40" cy="40" r="18" fill="white" />
      </svg>
    );
  }

  if (category === 'number') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1">
        <span
          className="text-[32px] font-black leading-none"
          style={{ color: accent }}
        >
          42k
        </span>
        <div
          className="w-10 h-0.5 rounded-full"
          style={{ background: accent, opacity: 0.3 }}
        />
        <span className="text-[11px] font-medium text-gray-400">Total</span>
      </div>
    );
  }

  if (category === 'table') {
    return (
      <svg
        viewBox="0 0 200 80"
        className="w-full h-full"
        preserveAspectRatio="none"
      >
        {[0, 1, 2, 3].map((i) => (
          <rect
            key={i}
            x="10"
            y={10 + i * 18}
            width="180"
            height="12"
            rx="3"
            fill={accent}
            opacity={i === 0 ? 0.25 : 0.1}
          />
        ))}
        {[60, 120].map((x) => (
          <line
            key={x}
            x1={x}
            y1="10"
            x2={x}
            y2="78"
            stroke={accent}
            strokeWidth="0.5"
            opacity="0.3"
          />
        ))}
      </svg>
    );
  }

  if (category === 'scatter') {
    const dots = [
      [30, 20],
      [60, 50],
      [90, 15],
      [120, 60],
      [150, 30],
      [40, 65],
      [170, 45],
      [80, 35],
    ];
    return (
      <svg
        viewBox="0 0 200 80"
        className="w-full h-full"
        preserveAspectRatio="none"
      >
        {dots.map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={i % 3 === 0 ? 5 : 3.5}
            fill={accent}
            opacity={0.6 + (i % 4) * 0.1}
          />
        ))}
      </svg>
    );
  }

  /* default */
  return (
    <div className="w-full h-full flex items-center justify-center">
      <BarChart2
        className="w-10 h-10"
        style={{ color: accent, opacity: 0.3 }}
      />
    </div>
  );
};

/* ── Chart card ─────────────────────────────────────────────────── */

const ChartCard = ({ item }: { item: ChartItem }) => {
  const { t } = useTranslation();

  const chartUrl = `${process.env.NEXT_PUBLIC_SUPERSET_URL}${item.slice_url || '#'}`;
  const category = getChartCategory(item.viz_type);
  const { bg, accent, Icon, label } = CHART_STYLES[category];
  const createdByName = item.created_by
    ? `${item.created_by.first_name} ${item.created_by.last_name}`.trim()
    : null;

  return (
    <div className="group relative bg-white rounded-2xl border border-gray-100 flex flex-col overflow-hidden shadow-sm transition-all duration-300 hover:shadow-xl hover:border-teal-200/60 hover:-translate-y-0.5">
      {/* ── Preview ── */}
      <div
        className={`relative h-36 ${bg} overflow-hidden rounded-t-2xl cursor-pointer`}
        onClick={() => window.open(chartUrl, '_blank')}
      >
        <div className="w-full h-full transition-transform duration-500 group-hover:scale-[1.03]">
          <ChartPreview item={item} category={category} accent={accent} />
        </div>

        {/* hover overlay */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/10 transition-colors duration-300 pointer-events-none">
          <div
            className="opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-white/90 backdrop-blur-sm rounded-xl px-3 py-1.5 flex items-center gap-1.5 text-[13px] font-semibold shadow-md"
            style={{ color: accent }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {t('charts.viewDetails')}
          </div>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="px-5 pt-4 pb-2 flex flex-col gap-3 flex-1">
        {/* type badge */}
        <div
          className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full border text-[11px] font-semibold tracking-wide"
          style={{
            background: `${accent}12`,
            borderColor: `${accent}30`,
            color: accent,
          }}
        >
          <Icon className="w-3 h-3" />
          {formatVizType(item.viz_type)}
        </div>

        {/* title */}
        <h3
          className="text-[16px] font-bold leading-snug text-gray-900 line-clamp-2 cursor-pointer hover:text-teal-700 transition-colors"
          title={item.slice_name}
          onClick={() => window.open(chartUrl, '_blank')}
        >
          {item.slice_name}
        </h3>

        {/* accent bar */}
        <div
          className="w-8 h-0.5 rounded-full opacity-30 group-hover:w-16 group-hover:opacity-70 transition-all duration-500"
          style={{ background: accent }}
        />

        {/* meta */}
        <div className="space-y-2">
          {item.datasource_name_text && (
            <div className="flex items-center gap-2 text-[13px] text-gray-500">
              <Database className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <span className="truncate" title={item.datasource_name_text}>
                {item.datasource_name_text}
              </span>
            </div>
          )}
          {createdByName && (
            <div className="flex items-center gap-2 text-[13px] text-gray-500">
              <User2 className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <span>{createdByName}</span>
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="px-5 pb-5 pt-3 mt-auto">
        <a
          href={chartUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full flex items-center justify-center gap-2 h-9 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          {t('charts.viewDetails')}
        </a>
      </div>
    </div>
  );
};

/* ── ChartList page ─────────────────────────────────────────────── */

type ChartSortOption = 'default' | 'title_asc' | 'title_desc';

const ChartList = ({ filterByDagId = '' }: ChartListProps) => {
  const { t } = useTranslation();
  const { searchQuery } = useSearch();
  const { data, isFetching } = useGetChartsQuery(searchQuery);
  const { publicRuntimeConfig } = getConfig();

  const [localSearch, setLocalSearch] = useState('');
  const [vizTypeFilter, setVizTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState<ChartSortOption>('default');
  const [sortOpen, setSortOpen] = useState(false);

  const vizCategories = useMemo(() => {
    if (!data?.result) return [] as ChartCategory[];
    const cats = new Set<ChartCategory>();
    (data.result as unknown as ChartItem[]).forEach((c) =>
      cats.add(getChartCategory(c.viz_type))
    );
    return Array.from(cats);
  }, [data]);

  const finalCharts = useMemo((): { result: ChartItem[] } => {
    if (!data?.result) return { result: [] };

    let charts: ChartItem[] = data.result as unknown as ChartItem[];

    if (filterByDagId) {
      charts = charts.filter((element: ChartItem) => {
        const datasource = element.datasource_name_text || '';
        const extractedDagId = datasource.split('.').pop() || '';
        return extractedDagId === filterByDagId;
      });
    }

    if (localSearch.trim()) {
      const q = localSearch.toLowerCase();
      charts = charts.filter((c) => c.slice_name.toLowerCase().includes(q));
    }

    if (vizTypeFilter !== 'all') {
      charts = charts.filter(
        (c) => getChartCategory(c.viz_type) === vizTypeFilter
      );
    }

    if (sortBy === 'title_asc') {
      charts = [...charts].sort((a, b) =>
        a.slice_name.localeCompare(b.slice_name)
      );
    } else if (sortBy === 'title_desc') {
      charts = [...charts].sort((a, b) =>
        b.slice_name.localeCompare(a.slice_name)
      );
    } else {
      charts = [...charts].sort(
        (a, b) => b.changed_on_dttm - a.changed_on_dttm
      );
    }

    return { result: charts };
  }, [data, filterByDagId, localSearch, vizTypeFilter, sortBy]);

  const hasActiveFilters =
    !!localSearch || vizTypeFilter !== 'all' || sortBy !== 'default';

  const clearAll = () => {
    setLocalSearch('');
    setVizTypeFilter('all');
    setSortBy('default');
  };

  const SORT_OPTIONS: { value: ChartSortOption; label: string }[] = [
    { value: 'default', label: t('charts.sortDefault') },
    { value: 'title_asc', label: t('charts.sortTitleAsc') },
    { value: 'title_desc', label: t('charts.sortTitleDesc') },
  ];
  const currentSort = SORT_OPTIONS.find((s) => s.value === sortBy)!;

  const chartsExist = finalCharts.result.length > 0;
  const hasRawData = (data?.result?.length ?? 0) > 0;
  const hasNoDataAtAll = !isFetching && !hasRawData;

  if (hasNoDataAtAll) {
    return (
      <div className="h-full flex flex-col overflow-visible px-8 py-6 gap-6">
        <div>
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {t('topbar.charts')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('charts.pageSubtitle')}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden min-h-[463px] flex items-center justify-center shadow-sm">
          <div className="flex flex-col items-center text-center max-w-[400px] px-6">
            <div className="w-24 h-24 bg-teal-50 rounded-2xl flex items-center justify-center mb-8">
              <BarChart2 className="w-12 h-12 text-teal-500" />
            </div>
            <h3
              className="text-[24px] font-semibold text-gray-900 mb-3"
              style={{ letterSpacing: '-0.4px' }}
            >
              {t('charts.noChartsAvailable')}
            </h3>
            <p className="text-[15px] text-gray-500 leading-6 mb-8">
              {t('charts.noChartsAvailableDescription')}
            </p>
            {!filterByDagId && (
              <button
                onClick={() =>
                  window.open(
                    `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/chart/add`,
                    '_blank'
                  )
                }
                className="flex items-center gap-2 h-11 px-6 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors"
              >
                <BarChart2 className="w-4 h-4" />
                {t('charts.createChartBtn')}
              </button>
            )}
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
            {t('topbar.charts')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('charts.pageSubtitle')}
          </p>
        </div>
        {!filterByDagId && (
          <button
            onClick={() =>
              window.open(
                `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/chart/add`,
                '_blank'
              )
            }
            className="flex items-center gap-2 h-10 px-5 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors shadow-sm"
          >
            <BarChart2 className="w-4 h-4" />
            {t('charts.createChartBtn')}
          </button>
        )}
      </div>

      {/* ── Filter bar ── */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px] max-w-[320px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('charts.searchPlaceholder')}
            className="w-full h-10 pl-9 pr-8 rounded-xl border border-gray-200 bg-white text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-400 transition-colors"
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

        {/* Chart type tabs */}
        {vizCategories.length > 1 && (
          <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1">
            <button
              onClick={() => setVizTypeFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                vizTypeFilter === 'all'
                  ? 'bg-white text-gray-900 shadow-sm'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {t('charts.categoryAll')}
            </button>
            {vizCategories.map((cat) => {
              const { label, Icon } = CHART_STYLES[cat];
              const isActive = vizTypeFilter === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setVizTypeFilter(isActive ? 'all' : cat)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        )}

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
            {t('charts.resultsCount', { count: finalCharts.result.length })}
          </span>
          {hasActiveFilters && (
            <button
              onClick={clearAll}
              className="text-sm text-teal-600 hover:underline"
            >
              {t('charts.clearFilters')}
            </button>
          )}
        </div>
      </div>

      {/* ── Content ── */}
      {!chartsExist ? (
        <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden min-h-[463px] flex items-center justify-center shadow-sm">
          <div className="flex flex-col items-center text-center max-w-[400px] px-6">
            <div className="w-24 h-24 bg-teal-50 rounded-2xl flex items-center justify-center mb-8">
              <BarChart2 className="w-12 h-12 text-teal-500" />
            </div>
            <h3
              className="text-[24px] font-semibold text-gray-900 mb-3"
              style={{ letterSpacing: '-0.4px' }}
            >
              {localSearch
                ? t('charts.noSearchResults', { query: localSearch })
                : filterByDagId
                  ? t('charts.noChartsForDag')
                  : t('charts.noChartsAvailable')}
            </h3>
            <p className="text-[15px] text-gray-500 leading-6 mb-8">
              {filterByDagId
                ? t('charts.noChartsForDagId', { dagId: filterByDagId })
                : t('charts.noChartsAvailableDescription')}
            </p>
            {hasActiveFilters ? (
              <button
                onClick={clearAll}
                className="flex items-center gap-2 h-11 px-6 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors"
              >
                {t('charts.clearFilters')}
              </button>
            ) : (
              !filterByDagId && (
                <button
                  onClick={() =>
                    window.open(
                      `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}/chart/add`,
                      '_blank'
                    )
                  }
                  className="flex items-center gap-2 h-11 px-6 bg-teal-600 hover:bg-teal-700 text-white text-[14px] font-medium rounded-xl transition-colors"
                >
                  <BarChart2 className="w-4 h-4" />
                  {t('charts.createChartBtn')}
                </button>
              )
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {finalCharts.result.map((item) => (
            <ChartCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
};

export { ChartList };
