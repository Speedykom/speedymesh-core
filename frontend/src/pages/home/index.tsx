import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { isModuleEnabled } from '@/common/utils/modules';
import { usePermission } from '@/common/hooks/use-permission';
import GrowthChart, {
  ChartSeries,
} from '@/modules/home/components/GrowthChart';
import PageHeading from '@/common/components/ui/PageHeading';
import { useGetUserRolesQuery } from '@/modules/user/user';
import { Unauthorized } from '@/common/components/ui/Unauth';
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
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import { useUpdateAccessRequestMutation } from '@/modules/data-product/data-product';
import type { ActivityItem } from '@/modules/superadmin-dashboard/interface';
import { inter } from '@/lib/typography';
import {
  Workflow,
  Database,
  FileCheck,
  KeyRound,
  Building2,
  Users,
  User,
  Clock,
  Shield,
  MessageSquareText,
  Package,
  Globe,
  Bell,
  BarChart3,
} from 'lucide-react';
import { Loading } from '@/common/components/ui/Loading';
import { Avatar } from '@/common/components/ui/Avatar';
import { ActivityFeed } from '@/modules/home/components/ActivityFeed';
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
    color: '#655dfc',
    values: [],
  },
  {
    key: 'users',
    labelKey: 'homeDashboard.legendUsers',
    color: '#00426b',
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
  const { data: stats, isLoading: statsLoading } = useGetDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetDashboardMonthlyQuery(12);
  const { data: activityData, isLoading: activityLoading } =
    useGetRecentActivityQuery({ limit: 8 });

  const orgCount = useCountUp(stats?.org_count ?? 0, 900, 220);
  const userCount = useCountUp(stats?.user_count ?? 0, 900, 310);
  const pendingCount = useCountUp(stats?.pending_count ?? 0, 900, 400);
  const adminCount = useCountUp(stats?.admin_count ?? 0, 900, 490);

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
      <div className={`text-[#1f2937] antialiased ${inter.className}`}>
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('homeDashboard.title')}
              subtitle={t('homeDashboard.welcomeBack')}
              className="mb-0"
            />
          </header>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
            <StatCard
              variant="hero"
              label={t('homeDashboard.totalOrganisations')}
              value={orgCount}
              loading={statsLoading}
              icon={Building2}
              accent="bg-primary/10 text-primary"
            />

            <StatCard
              variant="hero"
              label={t('homeDashboard.activeUsers')}
              value={userCount}
              loading={statsLoading}
              icon={Users}
              accent="bg-[#00426b]/10 text-[#00426b]"
            />

            <StatCard
              variant="hero"
              label={t('homeDashboard.pendingInvitations')}
              value={pendingCount}
              loading={statsLoading}
              icon={Clock}
              accent="bg-amber-50 text-amber-600"
              href="/accounts?tab=pendingInvitations"
            />

            <StatCard
              variant="hero"
              label={t('homeDashboard.organisationAdmins')}
              value={adminCount}
              loading={statsLoading}
              icon={Shield}
              accent="bg-[#655dfc]/10 text-[#655dfc]"
            />
          </div>

          {/* Growth Chart */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6 min-w-0 overflow-hidden">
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
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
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
    color: '#655dfc',
    values: [],
  },
  {
    key: 'members',
    labelKey: 'orgDashboard.legendMembers',
    color: '#00426b',
    values: [],
  },
  {
    key: 'invitations',
    labelKey: 'orgDashboard.legendInvitations',
    color: '#f5a200',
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

  // Data-scope events are excluded server-side; render the page as received.
  const activities: ActivityItem[] = activityData?.activities ?? [];

  return (
    <Layout>
      <TopBar />
      <div className="font-sans text-[#1f2937] antialiased">
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('orgDashboard.title')}
              subtitle={t('orgDashboard.welcomeBack')}
              className="mb-0"
            />
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
            <StatCard
              variant="hero"
              label={t('orgDashboard.teamsInOrganisation')}
              value={teamCount}
              loading={statsLoading}
              icon={Users}
              accent="bg-primary/10 text-primary"
            />

            <StatCard
              variant="hero"
              label={t('orgDashboard.activeMembers')}
              value={memberCount}
              loading={statsLoading}
              icon={User}
              accent="bg-[#00426b]/10 text-[#00426b]"
            />

            <StatCard
              variant="hero"
              label={t('orgDashboard.pendingInvitations')}
              value={pendingCount}
              loading={statsLoading}
              icon={Clock}
              accent="bg-amber-50 text-amber-600"
              href="/accounts?tab=pendingInvitations"
            />

            <StatCard
              variant="hero"
              label={t('orgDashboard.teamAdminsAppointed')}
              value={teamAdminCount}
              loading={statsLoading}
              icon={MessageSquareText}
              accent="bg-[#655dfc]/10 text-[#655dfc]"
            />
          </div>

          <div className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6 min-w-0 overflow-hidden">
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
              />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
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
    color: '#00426b',
    values: [],
  },
  {
    key: 'contracts',
    labelKey: 'teamDashboard.legendContracts',
    color: '#f5a200',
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
    color: '#00426b',
    values: [],
  },
  {
    key: 'requests_sent',
    labelKey: 'userDashboard.legendRequestsSent',
    color: '#655dfc',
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
  const [updateRequest] = useUpdateAccessRequestMutation();
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());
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

  const handleRequestDecision = async (
    requestId: string,
    decision: 'APPROVED' | 'DENIED'
  ) => {
    setProcessingIds((prev) => new Set(prev).add(requestId));
    try {
      await updateRequest({
        request_id: requestId,
        request_decision: decision,
        user_language: localStorage.getItem('language') || 'EN',
      }).unwrap();
      await refetchInbound();
    } catch {
      // decision failed silently — the row remains in its current state
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(requestId);
        return next;
      });
    }
  };

  const quickStatRows = [
    {
      label: t('teamDashboard.pipelineFailures7d'),
      value: stats?.pipeline_failures ?? 0,
      borderColor: '#ef4444',
    },
    {
      label: t('teamDashboard.productsWithErrors'),
      value: stats?.products_with_errors ?? 0,
      borderColor: '#ef4444',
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
      borderColor: '#655dfc',
    },
  ];

  return (
    <Layout>
      <TopBar />
      <div className="font-sans text-[#1f2937] antialiased">
        <div>
          <header className="mb-8">
            <PageHeading
              title={t('teamDashboard.title')}
              subtitle={t('teamDashboard.welcomeBack')}
              className="mb-0"
            />
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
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
              accent="bg-[#00426b]/10 text-[#00426b]"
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
              accent="bg-[#655dfc]/10 text-[#655dfc]"
              href={accessRequestsHref}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
            <div className="lg:col-span-3 bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden">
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

            <div className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm">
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
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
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
                      const isProcessing = processingIds.has(req.id);
                      const statusColor =
                        req.status === 'APPROVED'
                          ? 'text-green-600 bg-green-50'
                          : req.status === 'DENIED'
                            ? 'text-red-600 bg-red-50'
                            : 'text-amber-600 bg-amber-50';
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
                            <span
                              className={`inline-block text-[11px] font-medium px-1.5 py-0.5 rounded mt-0.5 ${statusColor}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          {isPending && (
                            <div className="flex gap-2 flex-shrink-0">
                              <button
                                onClick={() =>
                                  handleRequestDecision(req.id, 'APPROVED')
                                }
                                disabled={isProcessing}
                                className="flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-white bg-primary rounded-md hover:bg-primary-hover transition-colors disabled:opacity-50"
                              >
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  width="12"
                                  height="12"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                {t('teamDashboard.approveBtn')}
                              </button>
                              <button
                                onClick={() =>
                                  handleRequestDecision(req.id, 'DENIED')
                                }
                                disabled={isProcessing}
                                className="flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-white bg-[#ef4444] rounded-md hover:bg-[#dc2626] transition-colors disabled:opacity-50"
                              >
                                <svg
                                  xmlns="http://www.w3.org/2000/svg"
                                  width="12"
                                  height="12"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <line x1="18" y1="6" x2="6" y2="18" />
                                  <line x1="6" y1="6" x2="18" y2="18" />
                                </svg>
                                {t('teamDashboard.declineBtn')}
                              </button>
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

            <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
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
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

function StandardUserDashboard() {
  const { t, i18n } = useTranslation();
  const { data: stats, isLoading: statsLoading } =
    useGetUserDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetUserDashboardMonthlyQuery(12);
  useGetUserRecentActivityQuery({ limit: 8 });
  const { data: myRequestsData, isLoading: requestsLoading } =
    useGetMyAccessRequestsQuery();
  const { hasPermission } = usePermission();

  const myDataProductsHref =
    isModuleEnabled('data-products') && hasPermission('data-product:read')
      ? '/data-products'
      : undefined;
  // "Products I can access" means products already granted, not the public
  // catalog — links to the data-products "granted" tab, not /data-catalog.
  const productsCanAccessHref =
    isModuleEnabled('data-products') && hasPermission('data-product:read')
      ? '/data-products?tab=granted'
      : undefined;
  // No access-request:read scope exists — module gate only is intentional here.
  const accessRequestsHref = isModuleEnabled('access-requests')
    ? '/access-requests'
    : undefined;
  const pipelinesHref =
    isModuleEnabled('pipelines') && hasPermission('pipeline:read')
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
      borderColor: '#d97706',
    },
    {
      label: t('userDashboard.accessGranted'),
      value: stats?.access_granted ?? 0,
      borderColor: '#22c55e',
    },
    {
      label: t('userDashboard.requestsDeclined'),
      value: stats?.requests_declined ?? 0,
      borderColor: '#ef4444',
    },
    {
      label: t('userDashboard.productsInHub'),
      value: stats?.products_in_hub ?? 0,
      borderColor: '#3b82f6',
    },
    {
      label: t('userDashboard.myActivePipelines'),
      value: stats?.active_pipelines ?? 0,
      borderColor: '#655dfc',
    },
  ];

  const dataHubProducts = [
    {
      domain: t('userDashboard.domainEnergy'),
      domainClass: 'bg-[#dcfce7] text-[#166534]',
      isOpen: true,
      name: t('userDashboard.dataHubProduct1'),
      owner: t('userDashboard.ownerGreenGrid'),
    },
    {
      domain: t('userDashboard.domainFinance'),
      domainClass: 'bg-[#fef9c3] text-[#854d0e]',
      isOpen: false,
      name: t('userDashboard.dataHubProduct2'),
      owner: t('userDashboard.ownerRetailBase'),
    },
    {
      domain: t('userDashboard.domainTransport'),
      domainClass: 'bg-[#ffedd5] text-[#9a3412]',
      isOpen: false,
      name: t('userDashboard.dataHubProduct3'),
      owner: t('userDashboard.ownerTransCo'),
    },
    {
      domain: t('userDashboard.domainAnalytics'),
      domainClass: 'bg-[#f3e8ff] text-[#6b21a8]',
      isOpen: false,
      name: t('userDashboard.dataHubProduct4'),
      owner: t('userDashboard.ownerDataCo'),
    },
  ];

  return (
    <Layout>
      <TopBar />
      <div className="font-sans text-[#1f2937] antialiased">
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
              accent="bg-[#00426b]/10 text-[#00426b]"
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
              accent="bg-[#655dfc]/10 text-[#655dfc]"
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

          {/* Sent Access Requests + DataHub */}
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
                        <div className="w-8 h-8 rounded-full bg-gray-200 flex-shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3 bg-gray-200 rounded w-1/2" />
                          <div className="h-3 bg-gray-100 rounded w-1/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : sentRequests.length === 0 ? (
                  <p className="text-[14px] text-gray-400 text-center py-8">
                    {t('userDashboard.noSentRequests')}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {sentRequests.map((req) => {
                      const initials = (req.resource?.name ||
                        '?')[0].toUpperCase();
                      const statusColor =
                        req.status === 'APPROVED'
                          ? 'text-green-600 bg-green-50'
                          : req.status === 'DENIED'
                            ? 'text-red-600 bg-red-50'
                            : 'text-amber-600 bg-amber-50';
                      const statusLabel =
                        req.status === 'APPROVED'
                          ? t('userDashboard.statusApproved')
                          : req.status === 'DENIED'
                            ? t('userDashboard.statusDenied')
                            : t('userDashboard.statusPending');
                      const ownerName =
                        req.requester?.type === 'team'
                          ? req.requester.name
                          : (req.requester?.name ?? '');
                      return (
                        <div
                          key={req.id}
                          className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 transition-colors"
                        >
                          <div className="w-9 h-9 rounded-full bg-[#f5a200] flex items-center justify-center text-white text-[13px] font-medium flex-shrink-0">
                            {initials}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-gray-900 truncate">
                              {req.resource?.name ?? ''}
                            </p>
                            {ownerName && (
                              <p className="text-[12px] text-gray-500 truncate">
                                Owner: {ownerName}
                              </p>
                            )}
                            <span
                              className={`inline-block text-[11px] font-medium px-1.5 py-0.5 rounded mt-0.5 ${statusColor}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          {req.status === 'APPROVED' && (
                            <button className="flex-shrink-0 px-3 py-1.5 text-[12px] font-medium text-white bg-primary rounded-md hover:bg-primary-hover transition-colors">
                              {t('userDashboard.viewProduct')}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {!requestsLoading &&
                  (myRequestsData?.requests ?? []).length > 0 && (
                    <div className="mt-4 text-center">
                      <a
                        href="#"
                        className="text-[13.5px] font-medium text-primary hover:underline"
                      >
                        {t('userDashboard.viewAllRequests')}
                      </a>
                    </div>
                  )}
              </div>
            </div>

            {/* DataHub — Static */}
            <ModuleGate module="datahub">
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden">
                <div className="px-6 py-5 border-b border-gray-100">
                  <h2 className="text-[17px] font-medium text-gray-900">
                    {t('userDashboard.dataHubTitle')}
                  </h2>
                  <p className="text-[13px] text-gray-500 mt-0.5">
                    {t('userDashboard.dataHubSubtitle')}
                  </p>
                </div>
                <div className="divide-y divide-gray-100">
                  {dataHubProducts.map((product) => (
                    <div key={product.name} className="px-5 py-4">
                      {/* Tags row */}
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${product.domainClass}`}
                        >
                          {product.domain}
                        </span>
                        {product.isOpen ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#dcfce7] text-[#166534]">
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                            {t('userDashboard.statusOpen')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#ffedd5] text-[#9a3412]">
                            <svg
                              xmlns="http://www.w3.org/2000/svg"
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <rect
                                x="3"
                                y="11"
                                width="18"
                                height="11"
                                rx="2"
                                ry="2"
                              />
                              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </svg>
                            {t('userDashboard.statusLocked')}
                          </span>
                        )}
                      </div>
                      {/* Name + owner + action row */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="text-[13px] font-semibold text-gray-900 flex-1 min-w-0 truncate mr-1">
                          {product.name}
                        </p>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="text-[12px] text-gray-400 hidden sm:inline">
                            {product.owner}
                          </span>
                          {product.isOpen ? (
                            <button className="px-3 py-1.5 text-[12px] font-medium text-primary-700 border border-primary-700 rounded-md hover:bg-primary-50 transition-colors whitespace-nowrap">
                              {t('userDashboard.dataHubViewBtn')}
                            </button>
                          ) : (
                            <button className="px-3 py-1.5 text-[12px] font-medium text-white bg-primary-700 rounded-md hover:bg-primary-800 transition-colors whitespace-nowrap">
                              {t('userDashboard.dataHubRequestBtn')}
                            </button>
                          )}
                        </div>
                      </div>
                      {/* Owner visible only on mobile, below name */}
                      <p className="sm:hidden text-[11px] text-gray-400 mt-1">
                        {product.owner}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="px-6 py-4 text-center border-t border-gray-100">
                  <a
                    href="#"
                    className="text-[13.5px] font-medium text-primary hover:underline"
                  >
                    {t('userDashboard.dataHubExplore')}
                  </a>
                </div>
              </div>
            </ModuleGate>
          </div>
        </div>
      </div>
    </Layout>
  );
}

export default function Home() {
  const { data: rolesData, isLoading: rolesLoading } = useGetUserRolesQuery();

  if (rolesLoading) {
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

  return (
    <Layout>
      <TopBar />
      <Unauthorized />
    </Layout>
  );
}
