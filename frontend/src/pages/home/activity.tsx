import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { RetryState } from '@/common/components/ui/RetryState';
import { useGetUserRolesQuery } from '@/modules/user/user';
import { useGetRecentActivityQuery } from '@/modules/superadmin-dashboard/superadmin-dashboard';
import { useGetOrgRecentActivityQuery } from '@/modules/org-dashboard/org-dashboard';
import { useGetTeamRecentActivityQuery } from '@/modules/team-dashboard/team-dashboard';
import { useGetUserRecentActivityQuery } from '@/modules/user-dashboard/user-dashboard';
import type { ActivityItem } from '@/modules/superadmin-dashboard/interface';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';

// One page is fetched from the server at a time (server-side limit/offset).
// Event-type scoping per role is applied server-side, so the client renders
// exactly the page it receives.
const PAGE_SIZE = 10;

function PaginatedActivityFeed({
  activities,
  totalCount,
  page,
  onPageChange,
  isLoading,
  noActivityLabel,
}: {
  activities: ActivityItem[];
  totalCount: number;
  page: number;
  onPageChange: (page: number) => void;
  isLoading: boolean;
  noActivityLabel: string;
}) {
  const { t } = useTranslation();

  const lastSettledTotal = useRef(totalCount);
  useEffect(() => {
    if (!isLoading) lastSettledTotal.current = totalCount;
  }, [isLoading, totalCount]);
  const knownTotal = isLoading ? lastSettledTotal.current : totalCount;

  const totalPages = Math.max(1, Math.ceil(knownTotal / PAGE_SIZE));

  // Snap back to page 1 if the data genuinely shrank below the current page --
  // only ever judged on a settled response, never on a mid-fetch 0.
  useEffect(() => {
    if (!isLoading && page > totalPages) onPageChange(1);
  }, [isLoading, page, totalPages, onPageChange]);

  const startItem = knownTotal > 0 ? (page - 1) * PAGE_SIZE + 1 : 0;
  const endItem = Math.min(page * PAGE_SIZE, knownTotal);

  const getPageNumbers = (): (number | '...')[] => {
    const pages: (number | '...')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (page > 3) pages.push('...');
      for (
        let i = Math.max(2, page - 1);
        i <= Math.min(totalPages - 1, page + 1);
        i++
      ) {
        pages.push(i);
      }
      if (page < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  return (
    <>
      <ActivityFeed
        activities={activities}
        isLoading={isLoading}
        noActivityLabel={noActivityLabel}
        eventLabel={(type) =>
          t(`homeDashboard.eventType.${type}.title`, {
            defaultValue: type.replace(/_/g, ' '),
          })
        }
      />

      {knownTotal > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mt-6 pt-4 border-t border-gray-100">
          <p className="text-[13px] text-gray-500">
            {t('pagination.showing')}{' '}
            <span className="font-medium text-gray-800">
              {startItem}–{endItem}
            </span>{' '}
            {t('pagination.of')}{' '}
            <span className="font-medium text-gray-800">{knownTotal}</span>{' '}
            {t('pagination.results')}
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <Button
                variant="neutral"
                icon={ChevronLeft}
                disabled={page === 1}
                onClick={() => onPageChange(page - 1)}
                aria-label={t('pagination.prev')}
              />

              {getPageNumbers().map((p, i) =>
                p === '...' ? (
                  <span
                    key={`ellipsis-${i}`}
                    className="w-9 h-9 flex items-center justify-center text-[13px] text-gray-500"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => onPageChange(p)}
                    className={`w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors ${
                      p === page
                        ? 'bg-primary text-white border border-primary'
                        : 'bg-white border border-gray-200 text-gray-800 hover:border-primary hover:text-primary'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}

              <Button
                variant="neutral"
                icon={ChevronRight}
                disabled={page === totalPages}
                onClick={() => onPageChange(page + 1)}
                aria-label={t('buttons.next')}
              />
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
      <TopBar />
      <div className="-mx-3 md:-mx-16 -my-10 bg-gray-50 p-8 font-sans text-gray-800 antialiased min-h-screen">
        <div className="max-w-[900px] mx-auto">
          <motion.header
            className="mb-8"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          >
            <Link
              href="/home/dashboard"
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
  const [page, setPage] = useState(1);
  const { data, isFetching } = useGetRecentActivityQuery({
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={data?.activities ?? []}
        totalCount={data?.total_count ?? 0}
        page={page}
        onPageChange={setPage}
        isLoading={isFetching}
        noActivityLabel={t('homeDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

function OrgAdminActivity() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, isFetching } = useGetOrgRecentActivityQuery({
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={data?.activities ?? []}
        totalCount={data?.total_count ?? 0}
        page={page}
        onPageChange={setPage}
        isLoading={isFetching}
        noActivityLabel={t('orgDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

function TeamAdminActivity() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, isFetching } = useGetTeamRecentActivityQuery({
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={data?.activities ?? []}
        totalCount={data?.total_count ?? 0}
        page={page}
        onPageChange={setPage}
        isLoading={isFetching}
        noActivityLabel={t('teamDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

function StandardUserActivity() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const { data, isFetching } = useGetUserRecentActivityQuery({
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  return (
    <ActivityPageShell>
      <PaginatedActivityFeed
        activities={data?.activities ?? []}
        totalCount={data?.total_count ?? 0}
        page={page}
        onPageChange={setPage}
        isLoading={isFetching}
        noActivityLabel={t('userDashboard.noRecentActivity')}
      />
    </ActivityPageShell>
  );
}

export default function ActivityPage() {
  const {
    data: rolesData,
    isLoading: rolesLoading,
    isFetching: rolesFetching,
    error: rolesError,
    refetch: refetchRoles,
  } = useGetUserRolesQuery();
  const { t } = useTranslation();

  // After a failure the query keeps its error while it tries again, so the
  // retry state stays up instead of flipping back to the loader.
  if (rolesLoading && !rolesError) {
    return (
      <ActivityPageShell>
        <div className="min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      </ActivityPageShell>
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

  // The roles did not load, or are not ones this page knows. "Page not found"
  // would be wrong here, and its button leads back to this same page.
  return (
    <Layout>
      <TopBar />
      <RetryState
        title={t('errorPage.activityLoadFailedTitle')}
        description={t('errorPage.homeLoadFailedDescription')}
        retryLabel={t('buttons.retry')}
        onRetry={() => void refetchRoles()}
        isRetrying={rolesFetching}
      />
    </Layout>
  );
}
