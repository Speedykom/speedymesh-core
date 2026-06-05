import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';
import GrowthChart, { ChartSeries } from './GrowthChart';
import { useGetUserRolesQuery } from '@/modules/user/user';
import { Unauthorized } from '@/common/components/common/unauth';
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

const EVENT_META: Record<string, { color: string; icon: React.ReactNode }> = {
  DATA_PRODUCT_CREATED: {
    color: '#5ca69e',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      </svg>
    ),
  },
  DATA_PRODUCT_DELETED: {
    color: '#ef4444',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6l-1 14H6L5 6" />
        <path d="M10 11v6" />
        <path d="M14 11v6" />
      </svg>
    ),
  },
  DATA_PRODUCT_DOWNLOADED: {
    color: '#3b82f6',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    ),
  },
  PIPELINE_CREATED: {
    color: '#8b5cf6',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
      </svg>
    ),
  },
  PIPELINE_DELETED: {
    color: '#ef4444',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6l-1 14H6L5 6" />
      </svg>
    ),
  },
  DATA_CONTRACT_CREATED: {
    color: '#f59e0b',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    ),
  },
  DATA_CONTRACT_DELETED: {
    color: '#ef4444',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6l-1 14H6L5 6" />
      </svg>
    ),
  },
  ACCESS_REQUEST_SUBMITTED: {
    color: '#3b82f6',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 6v6l4 2" />
      </svg>
    ),
  },
  ACCESS_REQUEST_APPROVED: {
    color: '#10b981',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
        <path d="m9 11 3 3L22 4" />
      </svg>
    ),
  },
  ACCESS_REQUEST_REVOKED: {
    color: '#f97316',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="15" y1="9" x2="9" y2="15" />
        <line x1="9" y1="9" x2="15" y2="15" />
      </svg>
    ),
  },
  COMMENT_ADDED: {
    color: '#6b7280',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
  ORGANIZATION_CREATED: {
    color: '#5ca69e',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
        <path d="M9 22v-4h6v4" />
        <path d="M8 6h.01" />
        <path d="M16 6h.01" />
        <path d="M12 6h.01" />
        <path d="M12 10h.01" />
        <path d="M12 14h.01" />
        <path d="M16 10h.01" />
        <path d="M16 14h.01" />
        <path d="M8 10h.01" />
        <path d="M8 14h.01" />
      </svg>
    ),
  },
  USER_INVITED: {
    color: '#3b82f6',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <line x1="19" x2="19" y1="8" y2="14" />
        <line x1="22" x2="16" y1="11" y2="11" />
      </svg>
    ),
  },
  INVITATION_ACCEPTED: {
    color: '#10b981',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <polyline points="16 11 18 13 22 9" />
      </svg>
    ),
  },
  TEAM_CREATED: {
    color: '#5ca69e',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        <line x1="20" x2="20" y1="8" y2="14" />
        <line x1="23" x2="17" y1="11" y2="11" />
      </svg>
    ),
  },
  TEAM_ADMIN_INVITED: {
    color: '#655dfc',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
        <line x1="12" x2="12" y1="8" y2="14" />
        <line x1="15" x2="9" y1="11" y2="11" />
      </svg>
    ),
  },
  TEAM_ADMIN_ACCOUNT_ACTIVATED: {
    color: '#10b981',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="m16 11 2 2 4-4" />
      </svg>
    ),
  },
  USER_DISABLED: {
    color: '#f59e0b',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="m4.9 4.9 14.2 14.2" />
      </svg>
    ),
  },
  USER_ENABLED: {
    color: '#10b981',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  USER_DEACTIVATED: {
    color: '#ef4444',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <line x1="17" x2="22" y1="11" y2="11" />
      </svg>
    ),
  },
  USER_REACTIVATED: {
    color: '#10b981',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="m16 11 2 2 4-4" />
      </svg>
    ),
  },
  USER_DELETED: {
    color: '#ef4444',
    icon: (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 6h18" />
        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
      </svg>
    ),
  },
};

const SUPER_ADMIN_EVENT_TYPES = new Set([
  'ORGANIZATION_CREATED',
  'USER_INVITED',
  'INVITATION_ACCEPTED',
  'USER_DISABLED',
  'USER_ENABLED',
  'USER_DELETED',
]);

const DEFAULT_EVENT_META = {
  color: '#9ca3af',
  icon: (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="10" />
    </svg>
  ),
};

function formatRelativeTime(isoString: string, locale: string): string {
  const diff = (new Date(isoString).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 2592000) return rtf.format(Math.round(diff / 86400), 'day');
  return rtf.format(Math.round(diff / 2592000), 'month');
}

function formatMonthLabel(yyyyMM: string, locale: string): string {
  const [year, month] = yyyyMM.split('-').map(Number);
  const d = new Date(year, month - 1, 1);
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: '2-digit',
  }).format(d);
}

const cardContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } },
};

const cardItem = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};

const activityContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.85 } },
};

const activityItem = {
  hidden: { opacity: 0, x: -16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.38, ease: 'easeOut' },
  },
};

function ActivityFeed({
  activities,
  isLoading,
  viewAllLabel,
  noActivityLabel,
}: {
  activities: ActivityItem[];
  isLoading: boolean;
  viewAllLabel: string;
  noActivityLabel: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {isLoading ? (
        <div className="flex flex-col gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex gap-4 py-4 animate-pulse">
              <div className="w-5 h-5 rounded-full bg-gray-200 flex-shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <div className="h-3 bg-gray-200 rounded w-1/4" />
                <div className="h-3 bg-gray-100 rounded w-1/2" />
                <div className="h-2 bg-gray-100 rounded w-1/6" />
              </div>
            </div>
          ))}
        </div>
      ) : activities.length === 0 ? (
        <p className="text-[14px] text-gray-400 text-center py-8">
          {noActivityLabel}
        </p>
      ) : (
        <motion.div
          className="flex flex-col"
          variants={activityContainer}
          initial="hidden"
          animate="visible"
        >
          {activities.map((activity, idx) => {
            const meta = EVENT_META[activity.event_type] ?? DEFAULT_EVENT_META;
            const isLast = idx === activities.length - 1;
            return (
              <motion.div
                key={activity.id}
                variants={activityItem}
                className={`flex items-start gap-4 py-5 ${isLast ? 'last:border-0 last:pb-0' : 'border-b border-gray-100'}`}
              >
                <div
                  className="flex-shrink-0 mt-0.5"
                  style={{ color: meta.color }}
                >
                  {meta.icon}
                </div>
                <div>
                  <h3 className="text-[14px] font-medium text-gray-900">
                    {t(`homeDashboard.eventType.${activity.event_type}`, {
                      defaultValue: activity.event_type.replace(/_/g, ' '),
                    })}
                  </h3>
                  {(activity.resource_name || activity.user_name) && (
                    <p className="text-[13px] text-gray-500 mt-1">
                      {[activity.resource_name, activity.user_name]
                        .filter(Boolean)
                        .join(' — ')}
                    </p>
                  )}
                  <p className="text-[12px] text-gray-400 mt-1.5">
                    {formatRelativeTime(activity.timestamp, i18n.language)}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {!isLoading && activities.length > 0 && (
        <motion.div
          className="mt-8 text-center pb-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.15, duration: 0.4 }}
        >
          <a
            href="#"
            className="text-[13.5px] font-medium text-[#5ca69e] hover:underline flex items-center justify-center gap-1"
          >
            {viewAllLabel}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </a>
        </motion.div>
      )}
    </>
  );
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
    color: '#5ca69e',
    values: [],
  },
];

function SuperAdminDashboard() {
  const { t, i18n } = useTranslation();
  const { data: stats, isLoading: statsLoading } = useGetDashboardStatsQuery();
  const { data: monthly, isLoading: monthlyLoading } =
    useGetDashboardMonthlyQuery(12);
  const { data: activityData, isLoading: activityLoading } =
    useGetRecentActivityQuery(8);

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
  }, [monthly?.series]);

  const activities: ActivityItem[] = (activityData?.activities ?? []).filter(
    (a) => SUPER_ADMIN_EVENT_TYPES.has(a.event_type)
  );

  return (
    <Layout>
      <TopBar route="home" />
      <div
        className={`-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 text-[#1f2937] antialiased ${inter.className}`}
      >
        <div className="max-w-[1120px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <h1 className="text-[32px] font-semibold text-gray-900 leading-tight">
              {t('homeDashboard.title')}
            </h1>
            <p className="text-[15px] text-gray-500 mt-1">
              {t('homeDashboard.welcomeBack')}
            </p>
          </motion.header>

          {/* KPI Cards */}
          <motion.div
            className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6"
            variants={cardContainer}
            initial="hidden"
            animate="visible"
          >
            {/* Total Organisations */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#5ca69e] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
                  <path d="M9 22v-4h6v4" />
                  <path d="M8 6h.01" />
                  <path d="M16 6h.01" />
                  <path d="M12 6h.01" />
                  <path d="M12 10h.01" />
                  <path d="M12 14h.01" />
                  <path d="M16 10h.01" />
                  <path d="M16 14h.01" />
                  <path d="M8 10h.01" />
                  <path d="M8 14h.01" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : orgCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.totalOrganisations')}
                </div>
              </div>
            </motion.div>

            {/* Active Users */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#00426b] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : userCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.activeUsers')}
                </div>
              </div>
            </motion.div>

            {/* Pending Invitations */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#f5a200] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 6v6l4 2" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : pendingCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.pendingInvitations')}
                </div>
              </div>
            </motion.div>

            {/* Organisation Admins */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#655dfc] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : adminCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('homeDashboard.organisationAdmins')}
                </div>
              </div>
            </motion.div>
          </motion.div>

          {/* Growth Chart */}
          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.5 }}
          >
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="text-[17px] font-medium text-gray-900">
                {t('homeDashboard.chartTitle')}
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                {t('homeDashboard.chartSubtitle')}
              </p>
            </div>
            <div className="p-6 pb-8">
              <GrowthChart
                months={chartMonths}
                series={chartSeries}
                isLoading={monthlyLoading}
              />
            </div>
          </motion.div>

          {/* Recent Activity */}
          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.62 }}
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
              />
            </div>
          </motion.div>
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
    useGetOrgRecentActivityQuery(8);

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
  }, [monthly?.series]);

  const activities: ActivityItem[] = activityData?.activities ?? [];

  return (
    <Layout>
      <TopBar route="home" />
      <div className="-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 font-sans text-[#1f2937] antialiased">
        <div className="max-w-[1120px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <h1 className="text-[32px] font-semibold text-gray-900 leading-tight">
              {t('orgDashboard.title')}
            </h1>
            <p className="text-[15px] text-gray-500 mt-1">
              {t('orgDashboard.welcomeBack')}
            </p>
          </motion.header>

          <motion.div
            className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6"
            variants={cardContainer}
            initial="hidden"
            animate="visible"
          >
            {/* Teams in Organisation */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#5ca69e] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : teamCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('orgDashboard.teamsInOrganisation')}
                </div>
              </div>
            </motion.div>

            {/* Active Members */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#00426b] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : memberCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('orgDashboard.activeMembers')}
                </div>
              </div>
            </motion.div>

            {/* Pending Invitations */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#f5a200] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 6v6l4 2" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : pendingCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('orgDashboard.pendingInvitations')}
                </div>
              </div>
            </motion.div>

            {/* Team Admins Appointed */}
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#655dfc] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  <line x1="8" y1="10" x2="16" y2="10" />
                  <line x1="8" y1="14" x2="12" y2="14" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : teamAdminCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('orgDashboard.teamAdminsAppointed')}
                </div>
              </div>
            </motion.div>
          </motion.div>

          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm mb-6"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.5 }}
          >
            <div className="px-6 py-5 border-b border-gray-100">
              <h2 className="text-[17px] font-medium text-gray-900">
                {t('orgDashboard.chartTitle')}
              </h2>
              <p className="text-[13px] text-gray-500 mt-0.5">
                {t('orgDashboard.chartSubtitle')}
              </p>
            </div>
            <div className="p-6 pb-8">
              <GrowthChart
                months={chartMonths}
                series={chartSeries}
                isLoading={monthlyLoading}
              />
            </div>
          </motion.div>

          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.62 }}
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
              />
            </div>
          </motion.div>
        </div>
      </div>
    </Layout>
  );
}

const TEAM_ADMIN_CHART_SERIES_META: ChartSeries[] = [
  {
    key: 'pipeline_runs',
    labelKey: 'teamDashboard.legendPipelines',
    color: '#5ca69e',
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
    color: '#5ca69e',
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
    useGetTeamRecentActivityQuery(8);
  const {
    data: inboundData,
    isLoading: inboundLoading,
    refetch: refetchInbound,
  } = useGetTeamInboundRequestsQuery();
  const [updateRequest] = useUpdateAccessRequestMutation();
  const [processingIds, setProcessingIds] = useState<Set<string>>(new Set());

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
  }, [monthly?.series]);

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
      borderColor: '#22c55e',
    },
    {
      label: t('teamDashboard.inboundRequests'),
      value: stats?.inbound_requests ?? 0,
      borderColor: '#5ca69e',
    },
    {
      label: t('teamDashboard.outboundRequests'),
      value: stats?.outbound_requests ?? 0,
      borderColor: '#5ca69e',
    },
    {
      label: t('teamDashboard.teamMembers'),
      value: stats?.team_member_count ?? 0,
      borderColor: '#655dfc',
    },
  ];

  return (
    <Layout>
      <TopBar route="home" />
      <div className="-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 font-sans text-[#1f2937] antialiased">
        <div className="max-w-[1120px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <h1 className="text-[32px] font-semibold text-gray-900 leading-tight">
              {t('teamDashboard.title')}
            </h1>
            <p className="text-[15px] text-gray-500 mt-1">
              {t('teamDashboard.welcomeBack')}
            </p>
          </motion.header>

          <motion.div
            className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6"
            variants={cardContainer}
            initial="hidden"
            animate="visible"
          >
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#5ca69e] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 20V10" />
                  <path d="M18 20V4" />
                  <path d="M6 20v-4" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : pipelineCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('teamDashboard.activePipelines')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#00426b] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : productCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('teamDashboard.dataProducts')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#f5a200] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                  <polyline points="10 9 9 9 8 9" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : contractCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('teamDashboard.dataContracts')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#655dfc] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : pendingCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('teamDashboard.pendingAccessRequests')}
                </div>
              </div>
            </motion.div>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
            <motion.div
              className="lg:col-span-3 bg-white rounded-xl border border-gray-200 shadow-sm"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.5 }}
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('teamDashboard.chartTitle')}
                </h2>
                <p className="text-[13px] text-gray-500 mt-0.5">
                  {t('teamDashboard.chartSubtitle')}
                </p>
              </div>
              <div className="p-6 pb-8">
                <GrowthChart
                  months={chartMonths}
                  series={chartSeries}
                  isLoading={monthlyLoading}
                />
              </div>
            </motion.div>

            <motion.div
              className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.58 }}
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('teamDashboard.quickStats')}
                </h2>
              </div>
              <div className="p-4 flex flex-col gap-3">
                {quickStatRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between p-4 rounded-lg border border-gray-100"
                    style={{
                      borderLeftWidth: '4px',
                      borderLeftColor: row.borderColor,
                    }}
                  >
                    <span className="text-[13px] text-gray-500">
                      {row.label}
                    </span>
                    <span className="text-[22px] font-normal text-gray-900 leading-none">
                      {statsLoading ? '—' : row.value}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <motion.div
              className="bg-white rounded-xl border border-gray-200 shadow-sm"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.66 }}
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
                      const initials = (req.requester_name ||
                        req.requester ||
                        '?')[0].toUpperCase();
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
                          <div className="w-9 h-9 rounded-full bg-[#5ca69e] flex items-center justify-center text-white text-[13px] font-medium flex-shrink-0">
                            {initials}
                          </div>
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
                                className="flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium text-white bg-[#5ca69e] rounded-md hover:bg-[#4d9590] transition-colors disabled:opacity-50"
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
                      className="text-[13.5px] font-medium text-[#5ca69e] hover:underline"
                    >
                      {t('teamDashboard.viewAllRequests')}
                    </a>
                  </div>
                )}
              </div>
            </motion.div>

            <motion.div
              className="bg-white rounded-xl border border-gray-200 shadow-sm"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.72 }}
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
                />
              </div>
            </motion.div>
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
  useGetUserRecentActivityQuery(8);
  const { data: myRequestsData, isLoading: requestsLoading } =
    useGetMyAccessRequestsQuery();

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
  }, [monthly?.series]);

  const sentRequests = (myRequestsData?.requests ?? []).slice(0, 3);

  const accessOverviewRows = [
    {
      label: t('userDashboard.awaitingApproval'),
      value: stats?.pending_access_requests ?? 0,
      borderColor: '#f5a200',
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
      <TopBar route="home" />
      <div className="-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 font-sans text-[#1f2937] antialiased">
        <div className="max-w-[1120px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <h1 className="text-[32px] font-semibold text-gray-900 leading-tight">
              {t('userDashboard.title')}
            </h1>
            <p className="text-[15px] text-gray-500 mt-1">
              {t('userDashboard.welcomeBack', { name: '' }).replace(', .', '.')}
            </p>
          </motion.header>

          {/* KPI Cards */}
          <motion.div
            className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-6"
            variants={cardContainer}
            initial="hidden"
            animate="visible"
          >
            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#5ca69e] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : myDataProducts}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('userDashboard.myDataProducts')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#00426b] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : productsCanAccess}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('userDashboard.productsICanAccess')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#f5a200] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : pendingCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('userDashboard.pendingAccessRequests')}
                </div>
              </div>
            </motion.div>

            <motion.div
              variants={cardItem}
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm cursor-default"
            >
              <div className="h-[52px] bg-[#655dfc] flex items-center px-5 text-white">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 20V10" />
                  <path d="M18 20V4" />
                  <path d="M6 20v-4" />
                </svg>
              </div>
              <div className="p-6 pt-5">
                <div className="text-[32px] font-normal text-gray-900 leading-none mb-2">
                  {statsLoading ? '—' : activeCount}
                </div>
                <div className="text-[13px] text-gray-500">
                  {t('userDashboard.myActivePipelines')}
                </div>
              </div>
            </motion.div>
          </motion.div>

          {/* Chart + Access Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mb-6">
            <motion.div
              className="lg:col-span-3 bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.5 }}
            >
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
            </motion.div>

            <motion.div
              className="lg:col-span-2 bg-white rounded-xl border border-gray-200 shadow-sm"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.58 }}
            >
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-[17px] font-medium text-gray-900">
                  {t('userDashboard.accessOverviewTitle')}
                </h2>
              </div>
              <div className="p-4 flex flex-col gap-2">
                {accessOverviewRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between p-3 rounded-lg border border-gray-100"
                    style={{
                      borderLeftWidth: '4px',
                      borderLeftColor: row.borderColor,
                    }}
                  >
                    <span className="text-[13px] text-gray-500">
                      {row.label}
                    </span>
                    <span className="text-[22px] font-normal text-gray-900 leading-none">
                      {statsLoading ? '—' : row.value}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>

          {/* Sent Access Requests + DataHub */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <motion.div
              className="bg-white rounded-xl border border-gray-200 shadow-sm"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.66 }}
            >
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
                            <button className="flex-shrink-0 px-3 py-1.5 text-[12px] font-medium text-white bg-[#5ca69e] rounded-md hover:bg-[#4d9590] transition-colors">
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
                        className="text-[13.5px] font-medium text-[#5ca69e] hover:underline"
                      >
                        {t('userDashboard.viewAllRequests')}
                      </a>
                    </div>
                  )}
              </div>
            </motion.div>

            {/* DataHub — Static */}
            <motion.div
              className="bg-white rounded-xl border border-gray-200 shadow-sm min-w-0 overflow-hidden"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut', delay: 0.72 }}
            >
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
                          <button className="px-3 py-1.5 text-[12px] font-medium text-[#0f7b6c] border border-[#0f7b6c] rounded-md hover:bg-[#f0fdf9] transition-colors whitespace-nowrap">
                            {t('userDashboard.dataHubViewBtn')}
                          </button>
                        ) : (
                          <button className="px-3 py-1.5 text-[12px] font-medium text-white bg-[#0f7b6c] rounded-md hover:bg-[#0d6b5e] transition-colors whitespace-nowrap">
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
                  className="text-[13.5px] font-medium text-[#5ca69e] hover:underline"
                >
                  {t('userDashboard.dataHubExplore')}
                </a>
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

export default function Home() {
  const { t } = useTranslation();
  const { data: rolesData, isLoading: rolesLoading } = useGetUserRolesQuery();

  if (rolesLoading) {
    return (
      <Layout>
        <TopBar route="home" />
        <div className="flex items-center justify-center h-full py-24">
          <p className="text-gray-500">{t('common.loading')}</p>
        </div>
      </Layout>
    );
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
      <TopBar route="home" />
      <Unauthorized />
    </Layout>
  );
}
