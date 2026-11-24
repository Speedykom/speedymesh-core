import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { homeCatalogCarouselEnabled } from '@/modules/data-product/utils/home-catalog';
import { isModuleEnabled } from '@/common/utils/modules';
import { usePermission } from '@/common/hooks/use-permission';
import GrowthChart, {
  ChartSeries,
} from '@/modules/home/components/GrowthChart';
import PageHeading from '@/common/components/ui/PageHeading';
import HomeSearch from '@/modules/search/components/HomeSearch';
import { useGetUserRolesQuery } from '@/modules/user/user';
import { RetryState } from '@/common/components/ui/RetryState';
import {
  useGetDashboardStatsQuery,
  useGetDashboardMonthlyQuery,
  useGetRecentActivityQuery,
} from '@/modules/superadmin-dashboard/superadmin-dashboard';
import {
  useGetOrgDashboardStatsQuery,
  useGetOrgDashboardMonthlyQuery,
  useGetOrgRecentActivityQuery,
} from '@/modules/org-dashboard/org-dashboard';
import {
  useGetTeamDashboardStatsQuery,
  useGetTeamDashboardMonthlyQuery,
  useGetTeamRecentActivityQuery,
  useGetTeamInboundRequestsQuery,
} from '@/modules/team-dashboard/team-dashboard';
import {
  useGetUserDashboardStatsQuery,
  useGetUserDashboardMonthlyQuery,
  useGetUserRecentActivityQuery,
} from '@/modules/user-dashboard/user-dashboard';
import {
  useDecideAccessRequestMutation,
  useGetIncomingAccessRequestsQuery,
  useGetMyAccessRequestsQuery,
} from '@/modules/access-request/access-request';
import {
  RequestDetailModal,
  ViewDetailsButton,
} from '@/modules/access-request/components/RequestDetailModal';
import {
  useListDataProductsCatalogQuery,
  useGetDataProductsPermissionsQuery,
  useListDomainsQuery,
} from '@/modules/data-product/data-product';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Button from '@/common/components/ui/Button';
import {
  DataProduct,
  DataProductScope,
  DataProductPermission,
  Domain,
} from '@/modules/data-product/interface';
import type { ActivityItem } from '@/modules/superadmin-dashboard/interface';
import { inter } from '@/lib/typography';
import { Status } from '@/common/components/ui/Status';
import {
  Workflow,
  Database,
  FileCheck,
  KeyRound,
  Building2,
  Users,
  Network,
  Mail,
  UserCog,
  Package,
  Globe,
  Bell,
  BarChart3,
  AlertTriangle,
  Sparkles,
  Clock,
} from 'lucide-react';
import { Loading } from '@/common/components/ui/Loading';
import { Avatar } from '@/common/components/ui/Avatar';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import { StatCard } from '@/common/components/ui/StatCard';

function useCountUp(target: number, duration = 900, delay = 0) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target === 0) {
      setValue(0);
      return;
    }
    const id = setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        setValue(Math.round(eased * target));
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, delay);
    return () => clearTimeout(id);
  }, [target, duration, delay]);
  return value;
}

function formatMonthLabel(yyyyMM: string, locale: string): string {
  const [year, month] = yyyyMM.split('-').map(Number);
  const d = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: '2-digit',
  }).format(d);
}

const SUPER_ADMIN_CHART_SERIES_META: ChartSeries[] = [
  {
    key: 'organisations',
    labelKey: 'homeDashboard.legendOrganisations',
    color: 'rgb(var(--color-stat-violet))',
    values: [],
  },
  {
    key: 'users',
    labelKey: 'homeDashboard.legendUsers',
    color: 'rgb(var(--color-stat-navy))',
    values: [],
  },
  {
    key: 'products',
    labelKey: 'homeDashboard.legendProducts',
    color: 'rgb(var(--color-primary))',
    values: [],
  },
];

function SuperAdminDashboard() {
  const { t, i18n } = useTranslation();
  const { hasPermission } = usePermission();
  const { data: stats, isLoading: statsLoading } = useGetDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetDashboardMonthlyQuery(12);
  const { data: activityData, isLoading: activityLoading } =
    useGetRecentActivityQuery({ limit: 8 });

  const orgCount = useCountUp(stats?.org_count ?? 0, 900, 220);
  const adminCount = useCountUp(stats?.admin_count ?? 0, 900, 310);
  const pendingCount = useCountUp(stats?.pending_count ?? 0, 900, 400);
  const userCount = useCountUp(stats?.user_count ?? 0, 900, 490);

  const chartMonths = useMemo(() => {
    if (!monthly?.months) return [];
    return monthly.months.map((m) => formatMonthLabel(m, i18n.language));
  }, [monthly?.months, i18n.language]);

  const chartSeries = useMemo((): ChartSeries[] => {
    if (!monthly?.series)
      return SUPER_ADMIN_CHART_SERIES_META.map((s) => ({ ...s, values: [] }));
    return SUPER_ADMIN_CHART_SERIES_META.map((meta) => ({
      ...meta,
      values: monthly.series[meta.key as keyof typeof monthly.series] ?? [],
    }));
  }, [monthly]);

  // Event-type scoping is applied server-side; render the page as received.
  const activities: ActivityItem[] = activityData?.activities ?? [];

  return (
    <Layout>
      <TopBar />
      <div className={`text-gray-800 antialiased ${inter.className}`}>
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('homeDashboard.title')}
              subtitle={t('homeDashboard.welcomeBack')}
              className="mb-0"
            />
            <HomeSearch />
          </header>

          {/* KPI Cards */}
          <div
            data-testid="home-kpi-cards"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6"
          >
            <StatCard
              variant="hero"
              label={t('homeDashboard.totalOrganisations')}
              value={orgCount}
              loading={statsLoading}
              icon={Building2}
              accent="bg-primary/10 text-primary"
              href={
                hasPermission('organization:read')
                  ? '/organizations'
                  : undefined
              }
            />

            <StatCard
              variant="hero"
              label={t('homeDashboard.organisationAdmins')}
              value={adminCount}
              loading={statsLoading}
              icon={UserCog}
              accent="bg-stat-violet/10 text-stat-violet"
              href="/accounts?role=organization_admin"
            />

            <StatCard
              variant="hero"
              label={t('homeDashboard.pendingInvitations')}
              value={pendingCount}
              loading={statsLoading}
              icon={Mail}
              accent="bg-amber-50 text-amber-600"
              href="/accounts?tab=pendingInvitations"
            />

            <StatCard
              variant="hero"
              label={t('homeDashboard.activeUsers')}
              value={userCount}
              loading={statsLoading}
              icon={Users}
              accent="bg-stat-navy/10 text-stat-navy"
            />
          </div>

          {/* Growth Chart */}
          <div
            data-testid="home-growth-chart"
            className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6 min-w-0 overflow-hidden"
          >
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="text-[17px] font-medium text-gray-900">
                {t('homeDashboard.chartTitle')}
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                {t('homeDashboard.chartSubtitle')}
              </p>
            </div>
            <div className="p-4 sm:p-6 pb-8">
              <GrowthChart
                months={chartMonths}
                series={chartSeries}
                isLoading={monthlyLoading}
              />
            </div>
          </div>

          {/* Recent Activity */}
          <div
            data-testid="home-recent-activity"
            className="bg-white rounded-xl border border-gray-200 shadow-sm"
          >
            <div className="p-6">
              <h2 className="text-[17px] font-medium text-gray-900 mb-6">
                {t('homeDashboard.recentActivity')}
              </h2>
              <ActivityFeed
                activities={activities}
                isLoading={activityLoading}
                viewAllLabel={t('homeDashboard.viewAllActivity')}
                noActivityLabel={t('homeDashboard.noRecentActivity')}
                viewAllHref="/home/activity"
                eventLabel={(type) =>
                  t(`homeDashboard.eventType.${type}.title`, {
                    defaultValue: type.replace(/_/g, ' '),
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

const ORG_ADMIN_CHART_SERIES_META: ChartSeries[] = [
  {
    key: 'teams',
    labelKey: 'orgDashboard.legendTeams',
    color: 'rgb(var(--color-stat-violet))',
    values: [],
  },
  {
    key: 'members',
    labelKey: 'orgDashboard.legendMembers',
    color: 'rgb(var(--color-stat-navy))',
    values: [],
  },
  {
    key: 'invitations',
    labelKey: 'orgDashboard.legendInvitations',
    color: 'rgb(var(--color-stat-amber))',
    values: [],
  },
];

function OrgAdminDashboard() {
  const { t, i18n } = useTranslation();
  const { data: stats, isLoading: statsLoading } =
    useGetOrgDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetOrgDashboardMonthlyQuery(12);
  const { data: activityData, isLoading: activityLoading } =
    useGetOrgRecentActivityQuery({ limit: 8 });

  const teamCount = useCountUp(stats?.team_count ?? 0, 900, 220);
  const memberCount = useCountUp(stats?.member_count ?? 0, 900, 310);
  const pendingCount = useCountUp(stats?.pending_count ?? 0, 900, 400);
  const teamAdminCount = useCountUp(stats?.team_admin_count ?? 0, 900, 490);

  const chartMonths = useMemo(() => {
    if (!monthly?.months) return [];
    return monthly.months.map((m) => formatMonthLabel(m, i18n.language));
  }, [monthly?.months, i18n.language]);

  const chartSeries = useMemo((): ChartSeries[] => {
    if (!monthly?.series)
      return ORG_ADMIN_CHART_SERIES_META.map((s) => ({ ...s, values: [] }));
    return ORG_ADMIN_CHART_SERIES_META.map((meta) => ({
      ...meta,
      values: monthly.series[meta.key as keyof typeof monthly.series] ?? [],
    }));
  }, [monthly]);

  // Marks the month member_count stopped including disabled users
  // (SPEED-570), so the trend doesn't look like a real membership drop.
  const chartAnnotation = useMemo(() => {
    const flags = monthly?.meta?.member_counts_disabled_users;
    if (!flags) return undefined;
    for (let i = 1; i < flags.length; i++) {
      if (flags[i - 1] && !flags[i]) {
        return {
          index: i,
          label: t('orgDashboard.memberCountDefinitionChanged'),
        };
      }
    }
    return undefined;
  }, [monthly?.meta, t]);

  // Data-scope events are excluded server-side; render the page as received.
  const activities: ActivityItem[] = activityData?.activities ?? [];

  return (
    <Layout>
      <TopBar />
      <div className="font-sans text-gray-800 antialiased">
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('orgDashboard.title')}
              subtitle={t('orgDashboard.welcomeBack')}
              className="mb-0"
            />
            <HomeSearch />
          </header>

          <div
            data-testid="home-kpi-cards"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6"
          >
            <StatCard
              variant="hero"
              label={t('orgDashboard.teamsInOrganisation')}
              value={teamCount}
              loading={statsLoading}
              icon={Network}
              accent="bg-primary/10 text-primary"
              href="/organizations/teams"
            />

            <StatCard
              variant="hero"
              label={t('orgDashboard.activeMembers')}
              value={memberCount}
              loading={statsLoading}
              icon={Users}
              accent="bg-stat-navy/10 text-stat-navy"
            />

            <StatCard
              variant="hero"
              label={t('orgDashboard.pendingInvitations')}
              value={pendingCount}
              loading={statsLoading}
              icon={Mail}
              accent="bg-amber-50 text-amber-600"
              href="/accounts?tab=pendingInvitations"
            />

            <StatCard
              variant="hero"
              label={t('orgDashboard.teamAdminsAppointed')}
              value={teamAdminCount}
              loading={statsLoading}
              icon={UserCog}
              accent="bg-stat-violet/10 text-stat-violet"
              href="/accounts"
            />
          </div>

          <div
            data-testid="home-growth-chart"
            className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6 min-w-0 overflow-hidden"
          >
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="text-[17px] font-medium text-gray-900">
                {t('orgDashboard.chartTitle')}
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                {t('orgDashboard.chartSubtitle')}
              </p>
            </div>
            <div className="p-4 sm:p-6 pb-8">
              <GrowthChart
                months={chartMonths}
                series={chartSeries}
                isLoading={monthlyLoading}
                annotation={chartAnnotation}
              />
            </div>
          </div>

          <div
            data-testid="home-recent-activity"
            className="bg-white rounded-xl border border-gray-200 shadow-sm"
          >
            <div className="p-6">
              <h2 className="text-[17px] font-medium text-gray-900 mb-6">
                {t('orgDashboard.recentActivity')}
              </h2>
              <ActivityFeed
                activities={activities}
                isLoading={activityLoading}
                viewAllLabel={t('orgDashboard.viewAllActivity')}
                noActivityLabel={t('orgDashboard.noRecentActivity')}
                viewAllHref="/home/activity"
                eventLabel={(type) =>
                  t(`homeDashboard.eventType.${type}.title`, {
                    defaultValue: type.replace(/_/g, ' '),
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

const TEAM_ADMIN_CHART_SERIES_META: ChartSeries[] = [
  {
    key: 'pipeline_runs',
    labelKey: 'teamDashboard.legendPipelines',
    color: 'rgb(var(--color-primary))',
    values: [],
  },
  {
    key: 'products',
    labelKey: 'teamDashboard.legendProducts',
    color: 'rgb(var(--color-stat-navy))',
    values: [],
  },
  {
    key: 'contracts',
    labelKey: 'teamDashboard.legendContracts',
    color: 'rgb(var(--color-stat-amber))',
    values: [],
  },
];

const USER_CHART_SERIES_META: ChartSeries[] = [
  {
    key: 'my_products',
    labelKey: 'userDashboard.legendMyProducts',
    color: 'rgb(var(--color-primary))',
    values: [],
  },
  {
    key: 'pipeline_runs',
    labelKey: 'userDashboard.legendPipelineRuns',
    color: 'rgb(var(--color-stat-navy))',
    values: [],
  },
  {
    key: 'requests_sent',
    labelKey: 'userDashboard.legendRequestsSent',
    color: 'rgb(var(--color-stat-violet))',
    values: [],
  },
];

function TeamAdminDashboard() {
  const { t, i18n } = useTranslation();
  const { data: stats, isLoading: statsLoading } =
    useGetTeamDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetTeamDashboardMonthlyQuery(12);
  const { data: activityData, isLoading: activityLoading } =
    useGetTeamRecentActivityQuery({ limit: 8 });
  const {
    data: inboundData,
    isLoading: inboundLoading,
    refetch: refetchInbound,
  } = useGetTeamInboundRequestsQuery();
  const [decideRequest] = useDecideAccessRequestMutation();
  const [isDeciding, setIsDeciding] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(
    null
  );
  const [modalError, setModalError] = useState<string | null>(null);
  const { hasPermission } = usePermission();

  const pipelinesHref =
    isModuleEnabled('pipelines') && hasPermission('pipeline:read')
      ? '/pipelines'
      : undefined;
  const dataProductsHref =
    isModuleEnabled('data-products') && hasPermission('data-product:read')
      ? '/data-products'
      : undefined;
  const dataContractsHref =
    isModuleEnabled('data-contracts') && hasPermission('data-contract:read')
      ? '/data-contracts'
      : undefined;
  // No access-request:read scope exists — module gate only is intentional here.
  const accessRequestsHref = isModuleEnabled('access-requests')
    ? '/access-requests'
    : undefined;

  const pipelineCount = useCountUp(stats?.pipeline_count ?? 0, 900, 220);
  const productCount = useCountUp(stats?.data_product_count ?? 0, 900, 310);
  const contractCount = useCountUp(stats?.data_contract_count ?? 0, 900, 400);
  const pendingCount = useCountUp(
    stats?.pending_access_requests ?? 0,
    900,
    490
  );

  const chartMonths = useMemo(() => {
    if (!monthly?.months) return [];
    return monthly.months.map((m) => formatMonthLabel(m, i18n.language));
  }, [monthly?.months, i18n.language]);

  const chartSeries = useMemo((): ChartSeries[] => {
    if (!monthly?.series)
      return TEAM_ADMIN_CHART_SERIES_META.map((s) => ({ ...s, values: [] }));
    return TEAM_ADMIN_CHART_SERIES_META.map((meta) => ({
      ...meta,
      values: monthly.series[meta.key as keyof typeof monthly.series] ?? [],
    }));
  }, [monthly]);

  const activities: ActivityItem[] = activityData?.activities ?? [];
  const inboundRequests = inboundData?.requests ?? [];

  // Requests are decided in the same review modal as /access-requests, showing
  // that page's record, so the owner can always tell the requester why. Only
  // needed while a request here is pending.
  const { data: incomingData, isError: incomingFailed } =
    useGetIncomingAccessRequestsQuery(undefined, {
      skip: !inboundRequests.some((r) => r.status === 'PENDING'),
      refetchOnMountOrArgChange: true,
    });
  const incomingPending = !incomingData && !incomingFailed;
  const incomingById = new Map(
    (incomingData?.access_requests ?? []).map((r) => [r.id, r])
  );
  const selectedRequest = selectedRequestId
    ? (incomingById.get(selectedRequestId) ?? null)
    : null;

  const handleRequestDecision = async (
    requestId: string,
    decision: 'APPROVED' | 'DENIED',
    notes: string
  ) => {
    setIsDeciding(true);
    setModalError(null);
    try {
      await decideRequest({
        request_id: requestId,
        request_decision: decision,
        response_notes: notes,
      }).unwrap();
      await refetchInbound();
      setSelectedRequestId(null);
    } catch {
      setModalError(t('dataProductsGovernance.updateError'));
    } finally {
      setIsDeciding(false);
    }
  };

  const quickStatRows = [
    {
      label: t('teamDashboard.pipelineFailures7d'),
      value: stats?.pipeline_failures ?? 0,
      borderColor: 'rgb(var(--color-stat-red))',
    },
    {
      label: t('teamDashboard.productsWithErrors'),
      value: stats?.products_with_errors ?? 0,
      borderColor: 'rgb(var(--color-stat-red))',
    },
    {
      label: t('teamDashboard.inboundRequests'),
      value: stats?.inbound_requests ?? 0,
      borderColor: 'rgb(var(--color-primary))',
    },
    {
      label: t('teamDashboard.outboundRequests'),
      value: stats?.outbound_requests ?? 0,
      borderColor: 'rgb(var(--color-primary))',
    },
    {
      label: t('teamDashboard.teamMembers'),
      value: stats?.team_member_count ?? 0,
      borderColor: 'rgb(var(--color-stat-violet))',
    },
  ];

  return (
    <Layout>
      <TopBar />
      <div className="font-sans text-gray-800 antialiased">
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('teamDashboard.title')}
              subtitle={t('teamDashboard.welcomeBack')}
              className="mb-0"
            />
            <HomeSearch />
          </header>

          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6"
            data-testid="home-kpi-cards"
          >
            <StatCard
              variant="hero"
              label={t('teamDashboard.activePipelines')}
              value={pipelineCount}
              loading={statsLoading}
              icon={Workflow}
              accent="bg-primary/10 text-primary"
              href={pipelinesHref}
            />

            <StatCard
              variant="hero"
              label={t('teamDashboard.dataProducts')}
              value={productCount}
              loading={statsLoading}
              icon={Database}
              accent="bg-stat-navy/10 text-stat-navy"
              href={dataProductsHref}
            />

            <StatCard
              variant="hero"
              label={t('teamDashboard.dataContracts')}
              value={contractCount}
              loading={statsLoading}
              icon={FileCheck}
              accent="bg-amber-50 text-amber-600"
              href={dataContractsHref}
            />

            <StatCard
              variant="hero"
              label={t('teamDashboard.pendingAccessRequests')}
              value={pendingCount}
              loading={statsLoading}
              icon={KeyRound}
              accent="bg-stat-violet/10 text-stat-violet"
              href={accessRequestsHref}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
            <div
              className="lg:col-span-3 bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden"
              data-testid="home-growth-chart"
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('teamDashboard.chartTitle')}
                </h2>
                <p className="text-[13px] text-gray-500 mt-0.5">
                  {t('teamDashboard.chartSubtitle')}
                </p>
              </div>
              <div className="p-4 sm:p-6 pb-8">
                <GrowthChart
                  months={chartMonths}
                  series={chartSeries}
                  isLoading={monthlyLoading}
                />
              </div>
            </div>

            <div
              className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm"
              data-testid="team-quick-stats"
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('teamDashboard.quickStats')}
                </h2>
              </div>
              <div className="p-4 flex flex-col gap-3">
                {quickStatRows.map((row) => (
                  <StatCard
                    key={row.label}
                    variant="bar"
                    label={row.label}
                    value={row.value}
                    loading={statsLoading}
                    borderColor={row.borderColor}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div
              className="bg-white rounded-xl border border-gray-200 shadow-sm"
              data-testid="team-inbound-requests"
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('teamDashboard.inboundTitle')}
                </h2>
                <p className="text-[13px] text-gray-500 mt-0.5">
                  {t('teamDashboard.inboundSubtitle')}
                </p>
              </div>
              <div className="p-4">
                {inboundLoading ? (
                  <div className="flex flex-col gap-3">
                    {[...Array(3)].map((_, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 p-3 animate-pulse"
                      >
                        <div className="w-8 h-8 rounded-full bg-gray-200 flex-shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-gray-200 rounded w-1/2" />
                          <div className="h-3 bg-gray-100 rounded w-1/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : inboundRequests.length === 0 ? (
                  <p className="text-[14px] text-gray-400 text-center py-8">
                    {t('teamDashboard.noRecentActivity')}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {inboundRequests.map((req) => {
                      const isPending = req.status === 'PENDING';
                      const statusLabel =
                        req.status === 'APPROVED'
                          ? t('teamDashboard.approved')
                          : req.status === 'DENIED'
                            ? t('teamDashboard.denied')
                            : t('teamDashboard.pending');
                      return (
                        <div
                          key={req.id}
                          className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                          <Avatar
                            name={req.requester_name || req.requester}
                            size="sm"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-gray-900 truncate">
                              {req.requester}
                            </p>
                            <p className="text-[12px] text-gray-500 truncate">
                              {req.resource_name}
                            </p>
                            <Status status={req.status} label={statusLabel} />
                          </div>
                          {/* Spins while the popup's record loads; a request
                              that never shows up there gets no dead button. */}
                          {isPending &&
                            (incomingById.has(req.id) || incomingPending) && (
                              <div className="flex-shrink-0">
                                <ViewDetailsButton
                                  size="xs"
                                  label={t('accessRequestList.review')}
                                  loading={!incomingById.has(req.id)}
                                  onClick={() => {
                                    setModalError(null);
                                    setSelectedRequestId(req.id);
                                  }}
                                />
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {!inboundLoading && inboundRequests.length > 0 && (
                  <div className="mt-4 text-center">
                    <a
                      href="#"
                      className="text-[13.5px] font-medium text-primary hover:underline"
                    >
                      {t('teamDashboard.viewAllRequests')}
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div
              className="bg-white rounded-xl border border-gray-200 shadow-sm"
              data-testid="home-recent-activity"
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('teamDashboard.recentActivity')}
                </h2>
                <p className="text-[13px] text-gray-500 mt-0.5">
                  {t('teamDashboard.recentActivitySubtitle')}
                </p>
              </div>
              <div className="p-6">
                <ActivityFeed
                  activities={activities}
                  isLoading={activityLoading}
                  viewAllLabel={t('teamDashboard.viewAllActivity')}
                  noActivityLabel={t('teamDashboard.noRecentActivity')}
                  viewAllHref="/home/activity"
                  eventLabel={(type) =>
                    t(`homeDashboard.eventType.${type}.title`, {
                      defaultValue: type.replace(/_/g, ' '),
                    })
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <RequestDetailModal
        request={selectedRequest}
        onClose={() => {
          setSelectedRequestId(null);
          setModalError(null);
        }}
        onDecide={handleRequestDecision}
        isDeciding={isDeciding}
        error={modalError}
        onDismissError={() => setModalError(null)}
      />
    </Layout>
  );
}

const DATA_HUB_DOMAIN_CLASSES = [
  'bg-green-100 text-green-800',
  'bg-yellow-100 text-yellow-800',
  'bg-orange-100 text-orange-800',
  'bg-purple-100 text-purple-800',
  'bg-blue-100 text-blue-800',
];

function getDomainClass(domainName: string) {
  let hash = 0;
  for (let i = 0; i < domainName.length; i++) {
    hash = (hash * 31 + domainName.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % DATA_HUB_DOMAIN_CLASSES.length;
  return DATA_HUB_DOMAIN_CLASSES[index];
}

function StandardUserDashboard() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { data: stats, isLoading: statsLoading } =
    useGetUserDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetUserDashboardMonthlyQuery(12);
  useGetUserRecentActivityQuery({ limit: 8 });
  const {
    data: myRequestsData,
    isLoading: requestsLoading,
    refetch: refetchMyAccessRequests,
  } = useGetMyAccessRequestsQuery();
  const catalogEnabled = homeCatalogCarouselEnabled(isModuleEnabled);
  const {
    data: dataHubData,
    isLoading: dataHubLoading,
    isError: dataHubError,
    refetch: refetchDataHub,
  } = useListDataProductsCatalogQuery(
    { page: 1, recommended: true },
    { skip: !catalogEnabled }
  );
  // Both feed the carousel alone (its access badge and domain name), so they
  // follow its gate: with data products off, neither is requested.
  const { data: permissionsData } = useGetDataProductsPermissionsQuery(
    undefined,
    { skip: !catalogEnabled }
  );
  const { data: domainsData } = useListDomainsQuery(undefined, {
    skip: !catalogEnabled,
  });
  const [requestModalProduct, setRequestModalProduct] =
    useState<DataProduct | null>(null);
  const { hasPermission: hasGlobalPermission } = usePermission();

  const myDataProductsHref =
    isModuleEnabled('data-products') && hasGlobalPermission('data-product:read')
      ? '/data-products'
      : undefined;
  // "Products I can access" means products already granted, not the public
  // catalog — links to the data-products "granted" tab, not /data-catalog.
  const productsCanAccessHref =
    isModuleEnabled('data-products') && hasGlobalPermission('data-product:read')
      ? '/data-products?tab=granted'
      : undefined;
  // No access-request:read scope exists — module gate only is intentional here.
  const accessRequestsHref = isModuleEnabled('access-requests')
    ? '/access-requests'
    : undefined;
  const pipelinesHref =
    isModuleEnabled('pipelines') && hasGlobalPermission('pipeline:read')
      ? '/pipelines'
      : undefined;

  const myDataProducts = useCountUp(stats?.my_data_products ?? 0, 900, 130);
  const productsCanAccess = useCountUp(
    stats?.products_can_access ?? 0,
    900,
    220
  );
  const pendingCount = useCountUp(
    stats?.pending_access_requests ?? 0,
    900,
    310
  );
  const activeCount = useCountUp(stats?.active_pipelines ?? 0, 900, 400);

  const chartMonths = useMemo(() => {
    if (!monthly?.months) return [];
    return monthly.months.map((m) => formatMonthLabel(m, i18n.language));
  }, [monthly?.months, i18n.language]);

  const chartSeries = useMemo((): ChartSeries[] => {
    if (!monthly?.series)
      return USER_CHART_SERIES_META.map((s) => ({ ...s, values: [] }));
    return USER_CHART_SERIES_META.map((meta) => ({
      ...meta,
      values: monthly.series[meta.key as keyof typeof monthly.series] ?? [],
    }));
  }, [monthly]);

  const sentRequests = (myRequestsData?.requests ?? []).slice(0, 3);

  const accessOverviewRows = [
    {
      label: t('userDashboard.awaitingApproval'),
      value: stats?.pending_access_requests ?? 0,
      borderColor: 'rgb(var(--color-status-dot-warning))',
    },
    {
      label: t('userDashboard.accessGranted'),
      value: stats?.access_granted ?? 0,
      borderColor: 'rgb(var(--color-stat-green))',
    },
    {
      label: t('userDashboard.requestsDeclined'),
      value: stats?.requests_declined ?? 0,
      borderColor: 'rgb(var(--color-stat-red))',
    },
    {
      label: t('userDashboard.productsInHub'),
      value: stats?.products_in_hub ?? 0,
      borderColor: 'rgb(var(--color-stat-blue))',
    },
    {
      label: t('userDashboard.myActivePipelines'),
      value: stats?.active_pipelines ?? 0,
      borderColor: 'rgb(var(--color-stat-violet))',
    },
  ];

  const domainMap = useMemo(
    () =>
      Object.fromEntries(
        (domainsData ?? []).map((d: Domain) => [d.id, d.name])
      ),
    [domainsData]
  );

  const pendingIds = useMemo(
    () =>
      new Set(
        (myRequestsData?.requests ?? [])
          .filter((r) => r.status === 'PENDING')
          .map((r) => r.resource.id)
      ),
    [myRequestsData]
  );

  const hasPermission = (productId: string, scope: DataProductScope) =>
    (permissionsData ?? [])
      .find((dp: DataProductPermission) => dp.id === productId)
      ?.scopes?.includes(scope);

  const getOwnerName = (p: DataProduct) =>
    p.team?.members?.find((m) => m.role === 'owner')?.name || '';

  const dataHubProducts: DataProduct[] = (dataHubData?.resources ?? []).slice(
    0,
    4
  );

  return (
    <Layout>
      <TopBar />
      <div className="font-sans text-gray-800 antialiased">
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('userDashboard.title')}
              subtitle={t('userDashboard.welcomeBack', { name: '' }).replace(
                ', .',
                '.'
              )}
              className="mb-0"
            />
            <HomeSearch />
          </header>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
            <StatCard
              variant="hero"
              label={t('userDashboard.myDataProducts')}
              value={myDataProducts}
              loading={statsLoading}
              icon={Package}
              accent="bg-primary/10 text-primary"
              href={myDataProductsHref}
            />

            <StatCard
              variant="hero"
              label={t('userDashboard.productsICanAccess')}
              value={productsCanAccess}
              loading={statsLoading}
              icon={Globe}
              accent="bg-stat-navy/10 text-stat-navy"
              href={productsCanAccessHref}
            />

            <StatCard
              variant="hero"
              label={t('userDashboard.pendingAccessRequests')}
              value={pendingCount}
              loading={statsLoading}
              icon={Bell}
              accent="bg-amber-50 text-amber-600"
              href={accessRequestsHref}
            />

            <StatCard
              variant="hero"
              label={t('userDashboard.myActivePipelines')}
              value={activeCount}
              loading={statsLoading}
              icon={BarChart3}
              accent="bg-stat-violet/10 text-stat-violet"
              href={pipelinesHref}
            />
          </div>

          {/* Chart + Access Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
            <div className="lg:col-span-3 bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden">
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('userDashboard.chartTitle')}
                </h2>
                <p className="text-[13px] text-gray-500 mt-0.5">
                  {t('userDashboard.chartSubtitle')}
                </p>
              </div>
              <div className="p-4 sm:p-6 pb-8">
                <GrowthChart
                  months={chartMonths}
                  series={chartSeries}
                  isLoading={monthlyLoading}
                />
              </div>
            </div>

            <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm">
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('userDashboard.accessOverviewTitle')}
                </h2>
              </div>
              <div className="p-4 flex flex-col gap-2">
                {accessOverviewRows.map((row) => (
                  <StatCard
                    key={row.label}
                    variant="bar"
                    label={row.label}
                    value={row.value}
                    loading={statsLoading}
                    borderColor={row.borderColor}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Sent Access Requests + Data Catalog */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('userDashboard.sentRequestsTitle')}
                </h2>
                <p className="text-[13px] text-gray-500 mt-0.5">
                  {t('userDashboard.sentRequestsSubtitle')}
                </p>
              </div>
              <div className="p-4">
                {requestsLoading ? (
                  <div className="flex flex-col gap-3">
                    {[...Array(3)].map((_, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-3 p-3 animate-pulse"
                      >
                        <div className="w-9 h-9 rounded-lg bg-gray-200 flex-shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-gray-200 rounded w-1/2" />
                          <div className="h-3 bg-gray-100 rounded w-1/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : sentRequests.length === 0 ? (
                  <EmptyState
                    variant="flat"
                    icon={KeyRound}
                    title={t('userDashboard.noSentRequestsTitle')}
                    description={t('userDashboard.noSentRequests')}
                  />
                ) : (
                  <div className="flex flex-col gap-1">
                    {sentRequests.map((req) => {
                      const statusLabel =
                        req.status === 'APPROVED'
                          ? t('userDashboard.statusApproved')
                          : req.status === 'DENIED'
                            ? t('userDashboard.statusDenied')
                            : t('userDashboard.statusPending');
                      const ownerName = req.owner_name ?? '';
                      const goToResource = () =>
                        req.resource?.id &&
                        router.push(
                          `/data-products/${req.resource.id}?from=home`
                        );
                      return (
                        <div
                          key={req.id}
                          onClick={goToResource}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              goToResource();
                            }
                          }}
                          className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center text-primary flex-shrink-0">
                            <KeyRound className="w-4 h-4" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-gray-900 truncate">
                              {req.resource?.name ?? ''}
                            </p>
                            {ownerName && (
                              <p className="text-[12px] text-gray-500 truncate">
                                {t('dataCatalog.owner')}: {ownerName}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                            <Status status={req.status} label={statusLabel} />
                            {req.status === 'APPROVED' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  goToResource();
                                }}
                              >
                                {t('userDashboard.viewProduct')}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {!requestsLoading &&
                  (myRequestsData?.requests ?? []).length > 0 && (
                    <div className="mt-4 text-center">
                      <Link
                        href="/access-requests?tab=sent"
                        className="text-[13.5px] font-medium text-primary hover:underline"
                      >
                        {t('userDashboard.viewAllRequests')}
                      </Link>
                    </div>
                  )}
              </div>
            </div>

            {/* Data Catalog — live from the data product catalog */}
            {catalogEnabled && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden">
                <div className="px-6 py-5 border-b border-gray-100">
                  <h2 className="text-[17px] font-medium text-gray-900">
                    {t('userDashboard.dataHubTitle')}
                  </h2>
                  <p className="text-[13px] text-gray-500 mt-0.5">
                    {t('userDashboard.dataHubSubtitle')}
                  </p>
                </div>
                {dataHubLoading ? (
                  <div className="divide-y divide-gray-100">
                    {[...Array(3)].map((_, i) => (
                      <div
                        key={i}
                        className="px-5 py-4 flex items-start gap-3 animate-pulse"
                      >
                        <div className="w-9 h-9 rounded-lg bg-gray-200 flex-shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-gray-200 rounded w-1/4" />
                          <div className="h-3 bg-gray-100 rounded w-2/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : dataHubError ? (
                  <EmptyState
                    variant="flat"
                    icon={AlertTriangle}
                    title={t('userDashboard.dataHubErrorTitle')}
                    description={t('userDashboard.dataHubErrorDescription')}
                  />
                ) : dataHubProducts.length === 0 ? (
                  <EmptyState
                    variant="flat"
                    icon={Database}
                    title={t('userDashboard.noDataHubProductsTitle')}
                    description={t('userDashboard.noDataHubProducts')}
                  />
                ) : (
                  <div className="divide-y divide-gray-100">
                    {dataHubProducts.map((product) => {
                      const hasFullAccess =
                        hasPermission(product.id, DataProductScope.consume) ||
                        hasPermission(product.id, DataProductScope.own);
                      const isPending = pendingIds.has(product.id);
                      const domainName = product.domain
                        ? (domainMap[product.domain] ?? product.domain)
                        : '';
                      const ownerName = getOwnerName(product);
                      const purpose = product.description?.purpose;
                      const matchReasonLabel =
                        product.match_reason === 'domain'
                          ? t('userDashboard.matchReasonDomain')
                          : product.match_reason === 'tag'
                            ? t('userDashboard.matchReasonTag')
                            : product.match_reason === 'popular'
                              ? t('userDashboard.matchReasonPopular')
                              : null;
                      const goToProduct = () =>
                        router.push(`/data-products/${product.id}?from=home`);
                      return (
                        <div
                          key={product.id}
                          onClick={goToProduct}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            // Only react to a keydown on the row itself — the
                            // View/Request Access buttons are native <button>s
                            // that bubble their own Enter/Space keydown here
                            // too, which would otherwise navigate instead of
                            // (or racing) the button's own action.
                            if (e.target !== e.currentTarget) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              goToProduct();
                            }
                          }}
                          className="px-5 py-4 hover:bg-gray-50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center text-primary flex-shrink-0 mt-0.5">
                              <Database className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              {/* Tags row */}
                              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                {domainName && (
                                  <span
                                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${getDomainClass(domainName)}`}
                                  >
                                    {domainName}
                                  </span>
                                )}
                                {matchReasonLabel && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-primary">
                                    <Sparkles className="w-2.5 h-2.5" />
                                    {matchReasonLabel}
                                  </span>
                                )}
                              </div>
                              {/* Name + action row */}
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <p className="text-[13px] font-semibold text-gray-900 flex-1 min-w-0 truncate mr-1">
                                  {product.name}
                                </p>
                                {hasFullAccess ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      goToProduct();
                                    }}
                                  >
                                    {t('userDashboard.dataHubViewBtn')}
                                  </Button>
                                ) : isPending ? (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled
                                    icon={Clock}
                                    className="bg-orange-50 text-orange-600 border-orange-200"
                                  >
                                    {t('dataCatalog.requestPending')}
                                  </Button>
                                ) : (
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRequestModalProduct(product);
                                    }}
                                  >
                                    {t('userDashboard.dataHubRequestBtn')}
                                  </Button>
                                )}
                              </div>
                              {/* Owner — always visible, clearly labeled */}
                              {ownerName && (
                                <p className="text-[12px] text-gray-500 mt-1">
                                  {t('dataCatalog.owner')}: {ownerName}
                                </p>
                              )}
                              {purpose && (
                                <p className="text-[12px] text-gray-500 mt-1 line-clamp-1">
                                  {purpose}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="px-6 py-4 text-center border-t border-gray-100">
                  <Link
                    href="/data-catalog"
                    className="text-[13.5px] font-medium text-primary hover:underline"
                  >
                    {t('userDashboard.dataHubExplore')}
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <RequestAccessModal
        product={requestModalProduct}
        onClose={() => setRequestModalProduct(null)}
        onSuccess={() => {
          refetchMyAccessRequests();
          refetchDataHub();
        }}
      />
    </Layout>
  );
}

export default function Home() {
  const {
    data: rolesData,
    isLoading: rolesLoading,
    isFetching: rolesFetching,
    error: rolesError,
    refetch: refetchRoles,
  } = useGetUserRolesQuery();
  const { t } = useTranslation();

  // After a failure the query keeps its error while it tries again, so the
  // retry state stays up instead of flipping back to the loader, which would
  // restart the request over and over while the server is struggling.
  if (rolesLoading && !rolesError) {
    return <Loading />;
  }

  const isSuperAdmin = rolesData?.roles?.includes('super_admin');
  const isOrgAdmin = rolesData?.roles?.includes('organization_admin');
  const isTeamAdmin = rolesData?.roles?.includes('team_admin');
  const isStandardUser = rolesData?.roles?.includes('standard_user');

  if (isSuperAdmin) return <SuperAdminDashboard />;
  if (isOrgAdmin) return <OrgAdminDashboard />;
  if (isTeamAdmin) return <TeamAdminDashboard />;
  if (isStandardUser) return <StandardUserDashboard />;

  // The roles did not load, or are not ones this page knows. "Page not found"
  // would be wrong here, and its button leads back to this same page.
  return (
    <Layout>
      <TopBar />
      <RetryState
        title={t('errorPage.homeLoadFailedTitle')}
        description={t('errorPage.homeLoadFailedDescription')}
        retryLabel={t('buttons.retry')}
        onRetry={() => void refetchRoles()}
        isRetrying={rolesFetching}
      />
    </Layout>
  );
}
