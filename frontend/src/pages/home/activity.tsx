import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useGetUserRolesQuery } from '@/modules/user/user';
import { useGetRecentActivityQuery } from '@/modules/superadmin-dashboard/superadmin-dashboard';
import { useGetOrgRecentActivityQuery } from '@/modules/org-dashboard/org-dashboard';
import { useGetTeamRecentActivityQuery } from '@/modules/team-dashboard/team-dashboard';
import { useGetUserRecentActivityQuery } from '@/modules/user-dashboard/user-dashboard';
import type { ActivityItem } from '@/modules/superadmin-dashboard/interface';
import {
  ActivityFeed,
  SUPER_ADMIN_EVENT_TYPES,
  DATA_SCOPE_EVENT_TYPES,
} from './activityShared';

// Fetch a full page's worth of history rather than the dashboard preview count.
const ACTIVITY_LIMIT = 50;
const PAGE_SIZE = 10;

function PaginatedActivityFeed({
  activities,
  isLoading,
  noActivityLabel,
}: {
  activities: ActivityItem[];
  isLoading: boolean;
  noActivityLabel: string;
}) {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.ceil(activities.length / PAGE_SIZE);

  // Keep the page in range as data loads or shrinks.
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(1);
  }, [currentPage, totalPages]);

  const startIdx = (currentPage - 1) * PAGE_SIZE;
  const pagedActivities = activities.slice(startIdx, startIdx + PAGE_SIZE);
  const startItem = activities.length > 0 ? startIdx + 1 : 0;
  const endItem = Math.min(startIdx + PAGE_SIZE, activities.length);

  const getPageNumbers = (): (number | '...')[] => {
    const pages: (number | '...')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      for (
        let i = Math.max(2, currentPage - 1);
        i <= Math.min(totalPages - 1, currentPage + 1);
        i++
      ) {
        pages.push(i);
      }
      if (currentPage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <>
      <ActivityFeed
        activities={pagedActivities}
        isLoading={isLoading}
        noActivityLabel={noActivityLabel}
      />

      {!isLoading && activities.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-6 pt-4 border-t border-gray-100">
          <p className="text-[13px] text-[#6b7280]">
            {t('pagination.showing')}{' '}
            <span className="font-medium text-[#1f2937]">
              {startItem}–{endItem}
            </span>{' '}
            {t('pagination.of')}{' '}
            <span className="font-medium text-[#1f2937]">
              {activities.length}
            </span>{' '}
            {t('pagination.results')}
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                className="w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-primary hover:text-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => p - 1)}
                aria-label={t('pagination.prev')}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {getPageNumbers().map((p, i) =>
                p === '...' ? (
                  <span
                    key={`ellipsis-${i}`}
                    className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setCurrentPage(p)}
                    className={`w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors ${
                      p === currentPage
                        ? 'bg-primary text-white border border-primary'
                        : 'bg-white border border-[#e5e7eb] text-[#1f2937] hover:border-primary hover:text-primary'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}

              <button
                className="w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-primary hover:text-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => p + 1)}
                aria-label={t('pagination.next')}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function ActivityPageShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <Layout>
      <TopBar route="home" />
      <div className="-mx-3 md:-mx-16 -my-10 bg-[#f9fafb] p-8 font-sans text-[#1f2937] antialiased min-h-screen">
        <div className="max-w-[900px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <Link
              href="/home"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-gray-500 hover:text-gray-800 transition-colors mb-4"
            >
              <ArrowLeft size={16} />
              {t('homeDashboard.backToDashboard')}
            </Link>
            <h1 className="text-[32px] font-semibold text-gray-900 leading-tight">
              {t('homeDashboard.allActivityTitle')}
            </h1>
            <p className="text-[15px] text-gray-500 mt-1">
              {t('homeDashboard.allActivitySubtitle')}
            </p>
          </motion.header>

          <motion.div
            className="bg-white rounded-xl border border-gray-200 shadow-sm"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut', delay: 0.15 }}
          >
            <div className="p-6">{children}</div>
          </motion.div>
        </div>
      </div>
    </Layout>
  );
}

function SuperAdminActivity() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetRecentActivityQuery(ACTIVITY_LIMIT);
  const activities: ActivityItem[] = (data?.activities ?? []).filter((a) =>
    SUPER_ADMIN_EVENT_TYPES.has(a.event_type)
  );
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={activities}
        isLoading={isLoading}
        noActivityLabel={t('homeDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

function OrgAdminActivity() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetOrgRecentActivityQuery(ACTIVITY_LIMIT);
  const activities: ActivityItem[] = (data?.activities ?? []).filter(
    (a) => !DATA_SCOPE_EVENT_TYPES.has(a.event_type)
  );
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={activities}
        isLoading={isLoading}
        noActivityLabel={t('orgDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

function TeamAdminActivity() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetTeamRecentActivityQuery(ACTIVITY_LIMIT);
  const activities: ActivityItem[] = data?.activities ?? [];
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={activities}
        isLoading={isLoading}
        noActivityLabel={t('teamDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

function StandardUserActivity() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetUserRecentActivityQuery(ACTIVITY_LIMIT);
  const activities: ActivityItem[] = data?.activities ?? [];
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={activities}
        isLoading={isLoading}
        noActivityLabel={t('userDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

export default function ActivityPage() {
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

  if (isSuperAdmin) return <SuperAdminActivity />;
  if (isOrgAdmin) return <OrgAdminActivity />;
  if (isTeamAdmin) return <TeamAdminActivity />;
  if (isStandardUser) return <StandardUserActivity />;

  return (
    <Layout>
      <TopBar route="home" />
      <Unauthorized />
    </Layout>
  );
}
