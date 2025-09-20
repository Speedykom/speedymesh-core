import Layout from '@/common/components/Dashboard/Layout';
import TopBar from '@/common/components/Dashboard/TopBar';
import { Unauthorized } from '@/common/components/common/unauth';
import { usePermission } from '@/common/hooks/use-permission';
import { DashboardList } from '@/modules/superset/views/List';
import { useMeQuery } from '@modules/auth/auth';
import { useTranslation } from 'react-i18next';

export default function Dashboard() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading) return <p>{t('common.loading')}</p>;

  return (
    <Layout>
      {hasPermission('dashboard:read') && isMemberOfTeamOrOrg ? (
        <>
          <TopBar route="dashboards" />
          <DashboardList />
        </>
      ) : (
        <div>
          {!isMemberOfTeamOrOrg && (
            <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
              Some elements may not be visible due to limited access. You are
              not assigned to any organization or team!
            </p>
          )}
          <Unauthorized />
        </div>
      )}
    </Layout>
  );
}
