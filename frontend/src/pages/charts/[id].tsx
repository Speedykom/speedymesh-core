import { useEffect, useRef, useState } from 'react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import getConfig from 'next/config';
import { usePermission } from '@/common/hooks/use-permission';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ExternalLink, BarChart3 } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { useGetChartsQuery } from '@/modules/superset/superset';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';

const { publicRuntimeConfig } = getConfig();

type EmbedStatus = 'loading' | 'ready' | 'error';

type ChartListItem = {
  id: number;
  slice_name: string;
  slice_url?: string;
};

// Superset has no embedded-SDK route for a single chart (the SDK mounts
// dashboards only), so we frame its standalone explore view. `standalone=1`
// strips Superset's own nav/header, and auth rides the user's Superset SSO
// session — the same session the "Open in Superset" link already relies on.
const withStandalone = (sliceUrl: string) =>
  `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}${sliceUrl}${
    sliceUrl.includes('?') ? '&' : '?'
  }standalone=1`;

export default function SupersetChart() {
  const router = useRouter();
  const { t } = useTranslation();
  const id = router.query.id as string;
  const { hasPermission } = usePermission();
  const [status, setStatus] = useState<EmbedStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const canRead = hasPermission('chart:read');

  const { data: chartList } = useGetChartsQuery('', { skip: !canRead });
  const chart = chartList?.result?.find(
    (c: ChartListItem) => c.id.toString() === id
  );
  useSetLastBreadcrumb(chart?.slice_name);

  const timeoutRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (!chart?.slice_url || !canRead) return;
    setStatus('loading');
    timeoutRef.current = setTimeout(() => setStatus('error'), 15000);
    return () => clearTimeout(timeoutRef.current);
  }, [chart?.slice_url, canRead, attempt]);

  // The list resolved but this id is not in it — nothing to frame.
  useEffect(() => {
    if (canRead && chartList && !chart) setStatus('error');
  }, [canRead, chartList, chart]);

  if (!canRead) {
    return <Unauthorized />;
  }

  const supersetUrl = chart?.slice_url
    ? `${publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL}${chart.slice_url}`
    : publicRuntimeConfig.NEXT_PUBLIC_SUPERSET_URL;

  return (
    <Layout>
      <TopBar />

      <button
        onClick={() => router.push('/charts')}
        className="mb-4 inline-flex items-center gap-2 text-[14px] text-[#6b7280] hover:text-primary transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('charts.backToCharts')}
      </button>

      <div className="relative h-[calc(100vh-4rem)]">
        {chart?.slice_url && (
          <iframe
            key={attempt}
            src={withStandalone(chart.slice_url)}
            title={chart.slice_name}
            className={`w-full h-full border-0 ${
              status === 'ready' ? '' : 'invisible'
            }`}
            onLoad={() => {
              clearTimeout(timeoutRef.current);
              setStatus('ready');
            }}
          />
        )}

        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <PageLoader />
            <p className="text-[14px] text-[#6b7280]">
              {t('charts.loadingChart')}
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <EmptyState
              icon={BarChart3}
              title={t('charts.embedFailedTitle')}
              description={t('charts.embedFailedDescription')}
            >
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => setAttempt((n) => n + 1)}
                  className="flex items-center justify-center gap-2 h-9 px-5 bg-primary hover:bg-primary-hover text-white text-[14px] font-medium rounded-[6px] transition-colors"
                >
                  {t('charts.retry')}
                </button>
                <a
                  href={supersetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 h-9 px-5 border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] hover:border-primary/40 text-[14px] font-medium rounded-[6px] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  {t('charts.openInSuperset')}
                </a>
              </div>
            </EmptyState>
          </div>
        )}
      </div>
    </Layout>
  );
}
