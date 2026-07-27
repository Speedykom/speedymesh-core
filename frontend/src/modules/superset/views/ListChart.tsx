'use client';

import { useState, useMemo } from 'react';
import getConfig from 'next/config';
import { useTranslation } from 'react-i18next';
import PageHeading from '@/common/components/ui/PageHeading';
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
  ArrowUpDown,
} from 'lucide-react';

import { useGetChartsQuery } from '../superset';
import { useSearch } from '@/common/contexts/SearchContext';
import { EmptyState } from '@/common/components/ui/EmptyState';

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
  const { bg, accent, Icon } = CHART_STYLES[category];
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
        <PageHeading
          title={t('topbar.charts')}
          subtitle={t('charts.pageSubtitle')}
          className="mb-0"
        />
        <EmptyState
          icon={BarChart2}
          title={t('charts.noChartsAvailable')}
          description={t('charts.noChartsAvailableDescription')}
          action={
            !filterByDagId ? (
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
            ) : undefined
          }
        />
      </div>
    );
  }


  return (
    <div className="min-h-full px-8 py-6">
      {/* ── Header ── */}
      <PageHeading
        title={t('topbar.charts')}
        subtitle={t('charts.pageSubtitle')}
        className="mb-0 flex-wrap"
        action={
          !filterByDagId && (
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
          )
        }
      />

      {/* ── Toolbar ── */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('charts.searchPlaceholder')}
            className="w-full h-[41px] pl-10 pr-4 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors"
          />
        </div>

        {/* Chart type tabs */}
        {vizCategories.length > 1 && (
          <div className="flex items-center gap-1 bg-gray-100 rounded-[10px] p-1">
            <button
              onClick={() => setVizTypeFilter('all')}
              className={`px-3 py-1.5 rounded-[8px] text-[14px] font-medium transition-colors ${
                vizTypeFilter === 'all'
                  ? 'bg-white text-[#1f2937] shadow-sm'
                  : 'text-[#717171] hover:text-[#0B0B0B]'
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
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[14px] font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-[#1f2937] shadow-sm'
                      : 'text-[#717171] hover:text-[#0B0B0B]'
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
            {t('charts.resultsCount', { count: finalCharts.result.length })}
          </span>
          {hasActiveFilters && (
            <button
              onClick={clearAll}
              className="text-[14px] text-[#56a09a] hover:underline"
            >
              {t('charts.clearFilters')}
            </button>
          )}
        </div>
      </div>

      {/* ── Content ── */}
      {!chartsExist ? (
        <EmptyState
          icon={BarChart2}
          title={
            localSearch
              ? t('charts.noSearchResults', { query: localSearch })
              : filterByDagId
                ? t('charts.noChartsForDag')
                : t('charts.noChartsAvailable')
          }
          description={
            localSearch
              ? t('charts.tryDifferentSearch')
              : filterByDagId
                ? t('charts.noChartsForDagId', { dagId: filterByDagId })
                : t('charts.noChartsAvailableDescription')
          }
        />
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
