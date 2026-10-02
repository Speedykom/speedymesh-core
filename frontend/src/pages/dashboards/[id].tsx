import { useEffect, useRef, useState } from 'react';
import {
  embedDashboard,
  type EmbeddedDashboard,
} from '@superset-ui/embedded-sdk';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { getPublicEnv } from '@/common/config/public-env';
import { usePermission } from '@/common/hooks/use-permission';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ExternalLink, LayoutDashboard } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import {
  useEnableDashboardMutation,
  useGenerateGuestTokenMutation,
  useGetDashboardsQuery,
  useLazyGetDashboardChartCountQuery,
} from '@/modules/superset/superset';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Link from 'next/link';
import type { RestrictedDataProduct } from '@/modules/superset/interface';

type EmbedStatus = 'loading' | 'ready' | 'empty' | 'error';

export default function SupersetDashboard() {
  const router = useRouter();
  const id = router.query.id as string;
  const { hasPermission } = usePermission();

  return (
    <ModuleGate module="dashboards" fallback={<Unauthorized />}>
      {hasPermission('dashboard:read') ? (
        <SupersetDashboardContent id={id} />
      ) : (
        <Unauthorized />
      )}
    </ModuleGate>
  );
}

function SupersetDashboardContent({ id }: { id: string }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [enableDashboard] = useEnableDashboardMutation();
  const [generateGuestToken] = useGenerateGuestTokenMutation();
  const [fetchChartCount] = useLazyGetDashboardChartCountQuery();
  const mountRef = useRef<HTMLDivElement>(null);
  // Identifies the embed attempt that currently owns `mountRef`. The SDK's
  // unmount() empties that node, so a superseded attempt must never tear down.
  const runRef = useRef(0);
  const [status, setStatus] = useState<EmbedStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  // Data products whose charts render as "No data" for this viewer because
  // the guest token blanks them; named so an empty chart is not read as a fault.
  const [restricted, setRestricted] = useState<RestrictedDataProduct[]>([]);

  // Resolve the dashboard's title so the breadcrumb shows a name instead of the
  // raw id. The list query is the portal's only source of dashboard metadata
  // and is normally already cached by the /dashboards page the user came from.
  const { data: dashboardList } = useGetDashboardsQuery('');
  const dashboardTitle = dashboardList?.result?.find(
    (d: { id: number; dashboard_title: string }) => d.id.toString() === id
  )?.dashboard_title;
  useSetLastBreadcrumb(dashboardTitle);

  useEffect(() => {
    if (!id) return;

    const run = ++runRef.current;
    const ownsMountPoint = () => runRef.current === run;
    let cancelled = false;
    let embedded: EmbeddedDashboard | undefined;

    setStatus('loading');
    setRestricted([]);

    const embedDash = async () => {
      // A dashboard with no charts embeds "successfully" (guest token mints,
      // the iframe mounts) but Superset's own chart-loading progress inside
      // it never completes — there is nothing to signal completion — so it
      // spins forever with no error. Short-circuit before ever calling
      // embedDashboard rather than let the user stare at that stuck spinner.
      // A failed check is not a reason to block a real embed, so any
      // response other than a confirmed zero falls through to the normal flow.
      const chartCount = await fetchChartCount(id);
      if (cancelled) return;
      if ('data' in chartCount && chartCount.data?.chart_count === 0) {
        setStatus('empty');
        return;
      }

      // enable-embed is a mutation trigger, so a failed request resolves with
      // an `error` key instead of throwing. Surfacing that is the whole point:
      // before SPEED-903 it was ignored and the page just stayed blank.
      const response = await enableDashboard(id);
      if (cancelled) return;

      if (!('data' in response)) {
        setStatus('error');
        return;
      }

      const mountPoint = mountRef.current;
      if (!mountPoint) {
        setStatus('error');
        return;
      }

      embedded = await embedDashboard({
        id: response.data.result.uuid,
        supersetDomain: getPublicEnv('NEXT_PUBLIC_SUPERSET_GUEST_URL') ?? '',
        mountPoint,
        iframeTitle: t('dashboardFeature.embeddedDashboardTitle'),
        fetchGuestToken: async () => {
          const res = await generateGuestToken({
            id,
            uuid: response.data.result.uuid,
          });
          if (!('data' in res) || !res.data) return '';
          if (!cancelled) {
            setRestricted(res.data.restricted_data_products ?? []);
          }
          return res.data.token;
        },
        dashboardUiConfig: {
          hideTitle: true,
          hideTab: true,
          filters: {
            expanded: true,
            visible: true,
          },
        },
      });

      if (cancelled) {
        if (ownsMountPoint()) embedded.unmount();
        return;
      }

      setStatus('ready');
    };

    embedDash().catch(() => {
      if (!cancelled) setStatus('error');
    });

    return () => {
      cancelled = true;
      if (ownsMountPoint()) embedded?.unmount();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);

  const supersetUrl = `${getPublicEnv('NEXT_PUBLIC_SUPERSET_URL')}/superset/dashboard/${id}/`;

  return (
    <Layout>
      <TopBar />

      <button
        onClick={() => router.push('/dashboards')}
        className="mb-4 inline-flex items-center gap-2 text-[14px] text-[#6b7280] hover:text-primary transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        {t('dashboardFeature.backToDashboards')}
      </button>

      {status === 'ready' && restricted.length > 0 && (
        <InlineAlert
          variant="info"
          className="mb-4"
          data-testid="dashboard-restricted-products"
          message={
            <>
              {t('dashboardFeature.restrictedDataProducts')}{' '}
              {restricted.map((product, index) => (
                <span key={product.id ?? product.name}>
                  {index > 0 && ', '}
                  {product.id ? (
                    <Link
                      href={`/data-products/${product.id}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {product.name}
                    </Link>
                  ) : (
                    <span className="font-medium">{product.name}</span>
                  )}
                </span>
              ))}
              . {t('dashboardFeature.restrictedDataProductsHint')}
            </>
          }
        />
      )}

      {/* 4rem accounts for the fixed top bar; Layout's own content padding
          still adds a small amount of scroll beyond this, which is preferable
          to the previous h-screen overflowing by the top bar's height too. */}
      <div className="relative h-[calc(100vh-4rem)]">
        {/* The mount node stays rendered in every state — the SDK needs a live
            element to attach the iframe to, so it cannot be swapped out for the
            loader. It is only hidden until the dashboard is actually up. */}
        <div
          ref={mountRef}
          className={`h-full embed-iframe-container ${
            status === 'ready' ? '' : 'invisible'
          }`}
        />

        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <PageLoader />
            <p className="text-[14px] text-[#6b7280]">
              {t('dashboardFeature.loadingDashboard')}
            </p>
          </div>
        )}

        {status === 'empty' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <EmptyState
              icon={LayoutDashboard}
              title={t('dashboardFeature.emptyDashboardTitle')}
              description={t('dashboardFeature.emptyDashboardDescription')}
            >
              <a
                href={supersetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 h-9 px-5 border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] hover:border-primary/40 text-[14px] font-medium rounded-[6px] transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                {t('dashboardFeature.openInSuperset')}
              </a>
            </EmptyState>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <EmptyState
              icon={LayoutDashboard}
              title={t('dashboardFeature.embedFailedTitle')}
              description={t('dashboardFeature.embedFailedDescription')}
            >
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => setAttempt((n) => n + 1)}
                  className="flex items-center justify-center gap-2 h-9 px-5 bg-primary hover:bg-primary-hover text-white text-[14px] font-medium rounded-[6px] transition-colors"
                >
                  {t('dashboardFeature.retry')}
                </button>
                <a
                  href={supersetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 h-9 px-5 border border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb] hover:border-primary/40 text-[14px] font-medium rounded-[6px] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  {t('dashboardFeature.openInSuperset')}
                </a>
              </div>
            </EmptyState>
          </div>
        )}
      </div>
    </Layout>
  );
}
