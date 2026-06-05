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
import type { ActivityItem } from '@/modules/superadmin-dashboard/interface';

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

const DATA_SCOPE_EVENT_TYPES = new Set([
  'DATA_PRODUCT_CREATED',
  'DATA_PRODUCT_DELETED',
  'DATA_PRODUCT_DOWNLOADED',
  'PIPELINE_CREATED',
  'PIPELINE_DELETED',
  'DATA_CONTRACT_CREATED',
  'DATA_CONTRACT_DELETED',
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
      <div className="-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 font-sans text-[#1f2937] antialiased">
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

  const activities: ActivityItem[] = (activityData?.activities ?? []).filter(
    (a) => !DATA_SCOPE_EVENT_TYPES.has(a.event_type)
  );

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

  if (isSuperAdmin) return <SuperAdminDashboard />;
  if (isOrgAdmin) return <OrgAdminDashboard />;

  return (
    <Layout>
      <TopBar route="home" />
      <Unauthorized />
    </Layout>
  );
}
