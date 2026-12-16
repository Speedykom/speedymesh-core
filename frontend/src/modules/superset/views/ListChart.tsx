'use client';

import { useState, useMemo, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { selectTourFilterOpenRequest } from '@/common/redux/TourSlice';
import { getPublicEnv } from '@/common/config/public-env';
import { useTranslation } from 'react-i18next';
import {
  BarChart2,
  ExternalLink,
  TrendingUp,
  PieChart,
  Hash,
  Table2,
  Activity,
  Eye,
} from 'lucide-react';

import { useGetChartsQuery, useLazyGetChartThumbnailQuery } from '../superset';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import EntityCard from '@/common/components/ui/EntityCard';
import { useRouter } from 'next/router';
import { EmptyState } from '@/common/components/ui/EmptyState';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import ListSearchResults from '@/modules/search/components/ListSearchResults';
import { MIN_QUERY_LENGTH } from '@/modules/search/components/SearchPalette';
import { normalizeListQuery } from '@/modules/search/utils/listSearch';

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
  headerAction?: React.ReactNode;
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
  { bg: string; accent: string; Icon: any }
> = {
  line: {
    bg: 'bg-blue-50',
    accent: '#3b82f6',
    Icon: TrendingUp,
  },
  bar: {
    bg: 'bg-violet-50',
    accent: '#8b5cf6',
    Icon: BarChart2,
  },
  pie: {
    bg: 'bg-amber-50',
    accent: '#f59e0b',
    Icon: PieChart,
  },
  number: {
    bg: 'bg-primary-50',
    accent: '#14b8a6',
    Icon: Hash,
  },
  table: { bg: 'bg-slate-50', accent: '#64748b', Icon: Table2 },
  scatter: {
    bg: 'bg-rose-50',
    accent: '#f43f5e',
    Icon: Activity,
  },
  default: {
    bg: 'bg-gray-50',
    accent: '#9ca3af',
    Icon: BarChart2,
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
  const { t } = useTranslation();
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [fetchThumbnail, { data: fetchedThumbnail }] =
    useLazyGetChartThumbnailQuery();

  useEffect(() => {
    fetchThumbnail(String(item.id));
  }, [item.id, fetchThumbnail]);

  useEffect(() => {
    if (fetchedThumbnail) setThumbnailUrl(fetchedThumbnail);
  }, [fetchedThumbnail]);

  if (thumbnailUrl) {
    return (
      // The thumbnail is a runtime data URL returned by the authenticated API.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumbnailUrl}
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
        <span className="text-[11px] font-medium text-gray-400">
          {t('chartTypes.total')}
        </span>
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
  const router = useRouter();

  const chartUrl = `${getPublicEnv('NEXT_PUBLIC_SUPERSET_URL')}${item.slice_url || '#'}`;
  const category = getChartCategory(item.viz_type);
  const { bg, accent, Icon } = CHART_STYLES[category];
  const createdByName = item.created_by
    ? `${item.created_by.first_name} ${item.created_by.last_name}`.trim()
    : null;

  // Open the chart embedded inside the portal (mirrors the dashboard flow);
  // Superset itself stays one click away as a secondary action.
  const viewChart = () => router.push(`/charts/${item.id}`);
  const openInSuperset = () =>
    window.open(chartUrl, '_blank', 'noopener,noreferrer');

  const hero = (
    <div
      className={`relative h-36 ${bg} overflow-hidden cursor-pointer group/hero`}
      onClick={viewChart}
    >
      <div className="w-full h-full transition-transform duration-500 group-hover/hero:scale-[1.03]">
        <ChartPreview item={item} category={category} accent={accent} />
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover/hero:bg-black/10 transition-colors duration-300 pointer-events-none">
        <div
          className="opacity-0 group-hover/hero:opacity-100 transition-opacity duration-300 bg-white/90 backdrop-blur-sm rounded-[8px] px-3 py-1.5 flex items-center gap-1.5 text-[13px] font-semibold shadow-md"
          style={{ color: accent }}
        >
          <Eye className="w-3.5 h-3.5" />
          {t('charts.viewDetails')}
        </div>
      </div>
    </div>
  );

  const typeBadge = (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap"
      style={{
        background: `${accent}12`,
        borderColor: `${accent}30`,
        color: accent,
      }}
    >
      <Icon className="w-2.5 h-2.5" />
      {formatVizType(item.viz_type)}
    </span>
  );

  const metadata = [];
  if (item.datasource_name_text) {
    metadata.push({
      label: t('charts.datasource', { defaultValue: 'Source' }),
      value: item.datasource_name_text,
    });
  }
  if (createdByName) {
    metadata.push({
      label: t('charts.createdBy', { defaultValue: 'Created by' }),
      value: createdByName,
    });
  }

  return (
    <EntityCard
      hero={hero}
      title={item.slice_name}
      titleBadges={typeBadge}
      metadata={metadata}
      onClick={viewChart}
      primaryAction={{
        label: t('charts.viewDetails'),
        icon: <Eye className="w-4 h-4" />,
        onClick: viewChart,
      }}
      secondaryAction={
        <button
          onClick={(e) => {
            e.stopPropagation();
            openInSuperset();
          }}
          title={t('charts.openInSuperset')}
          aria-label={t('charts.openInSuperset')}
          className="flex items-center justify-center gap-2 h-9 px-4 border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] hover:border-primary/40 text-[14px] font-medium rounded-[6px] transition-colors whitespace-nowrap"
        >
          <ExternalLink className="w-4 h-4" />
          {t('charts.openInSuperset')}
        </button>
      }
    />
  );
};

/* ── ChartList page ─────────────────────────────────────────────── */

type ChartSortOption = 'default' | 'title_asc' | 'title_desc';

const EnabledChartList = ({
  filterByDagId = '',
  headerAction,
}: ChartListProps) => {
  const { t } = useTranslation();
  // The guided tour opens the filters on its filter step.
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  const chartTypeLabel = (category: ChartCategory) => {
    switch (category) {
      case 'line':
        return t('chartTypes.line');
      case 'bar':
        return t('chartTypes.bar');
      case 'pie':
        return t('chartTypes.pie');
      case 'number':
        return t('chartTypes.number');
      case 'table':
        return t('chartTypes.table');
      case 'scatter':
        return t('chartTypes.scatter');
      default:
        return t('chartTypes.chart');
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  // On the charts page a query goes to the global search, which matches
  // more than the name; a product's own chart list keeps filtering its
  // charts, which the search cannot narrow to one product.
  const query = normalizeListQuery(searchQuery);
  const searching = !filterByDagId && query.length >= MIN_QUERY_LENGTH;
  const { data, isFetching } = useGetChartsQuery(query, {
    skip: searching,
  });

  const [vizTypeFilter, setVizTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState<ChartSortOption>('default');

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
        const extractedDagId = datasource.split('.').pop();
        return extractedDagId === filterByDagId;
      });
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
  }, [data, filterByDagId, vizTypeFilter, sortBy]);

  const hasActiveFilters =
    !!query || vizTypeFilter !== 'all' || sortBy !== 'default';

  const clearAll = () => {
    setSearchQuery('');
    setVizTypeFilter('all');
    setSortBy('default');
  };

  const categoryCounts = useMemo(() => {
    const all = (data?.result as unknown as ChartItem[]) ?? [];
    const counts: Record<string, number> = { all: all.length };
    vizCategories.forEach((cat) => {
      counts[cat] = all.filter(
        (c) => getChartCategory(c.viz_type) === cat
      ).length;
    });
    return counts;
  }, [data?.result, vizCategories]);

  const SORT_OPTIONS: { value: ChartSortOption; label: string }[] = [
    { value: 'default', label: t('charts.sortDefault') },
    { value: 'title_asc', label: t('charts.sortTitleAsc') },
    { value: 'title_desc', label: t('charts.sortTitleDesc') },
  ];

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
      {/* ── Header ── */}
      {!filterByDagId && (
        <PageHeading
          title={t('topbar.charts')}
          subtitle={t('charts.pageSubtitle')}
          className="mb-0 flex-wrap"
        />
      )}

      {/* ── Toolbar ── */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
        <div className="w-full sm:flex-1 sm:min-w-[200px]">
          <SearchInput
            data-testid="charts-search"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('charts.searchPlaceholder')}
            debounceMs={filterByDagId ? 0 : undefined}
            isLoading={isFetching}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {headerAction ??
            (!filterByDagId && (
              <Button
                data-testid="create-chart-button"
                variant="primary"
                size="lg"
                icon={BarChart2}
                onClick={() =>
                  window.open(
                    `${getPublicEnv('NEXT_PUBLIC_SUPERSET_URL')}/chart/add`,
                    '_blank'
                  )
                }
                className="flex-1 sm:flex-none"
              >
                {t('charts.createChartBtn')}
              </Button>
            ))}

          <FilterPanel
            testId="charts-filter"
            forceOpen={tourWantsFilterOpen}
            className={searching ? 'hidden' : 'flex-1 sm:flex-none'}
            activeCount={
              (vizTypeFilter !== 'all' ? 1 : 0) + (sortBy !== 'default' ? 1 : 0)
            }
            onClear={() => {
              setVizTypeFilter('all');
              setSortBy('default');
            }}
            label={t('adminsManagement.filtersBtn')}
            clearLabel={t('buttons.clear')}
            sections={[
              ...(vizCategories.length > 1
                ? [
                    {
                      type: 'chip-group' as const,
                      label: t('charts.categoryLabel') || 'Chart Type',
                      value: vizTypeFilter,
                      onChange: setVizTypeFilter,
                      options: [
                        {
                          value: 'all',
                          label: t('charts.categoryAll'),
                          count: categoryCounts.all,
                        },
                        ...vizCategories.map((cat) => ({
                          value: cat,
                          label: chartTypeLabel(cat),
                          count: categoryCounts[cat],
                        })),
                      ],
                    },
                  ]
                : []),
              {
                type: 'radio-list' as const,
                label: t('charts.sortLabel') || 'Sort by',
                value: sortBy,
                onChange: (v: string) => setSortBy(v as ChartSortOption),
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
            <Button variant="link" onClick={clearAll}>
              {t('charts.clearFilters')}
            </Button>
          </div>
        )}
      </div>

      {/* ── Content ── */}
      <div data-testid="charts-list">
        {searching ? (
          <ListSearchResults q={query} type="chart" />
        ) : isFetching ? (
          <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : finalCharts.result.length === 0 ? (
          <EmptyState
            icon={BarChart2}
            title={
              query
                ? t('charts.noSearchResults', { query })
                : filterByDagId
                  ? t('charts.noChartsForDag')
                  : t('charts.noChartsAvailable')
            }
            description={
              query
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
    </div>
  );
};

const ChartList = (props: ChartListProps) => (
  <ModuleGate module="charts">
    <EnabledChartList {...props} />
  </ModuleGate>
);

export { ChartList };
