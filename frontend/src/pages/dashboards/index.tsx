import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { usePermission } from '@/common/hooks/use-permission';
import { DashboardList } from '@/modules/superset/views/List';
import { useMeQuery } from '@modules/auth/auth';
import { useTranslation } from 'react-i18next';
import { isModuleEnabled } from '@/common/config/modules';

export default function Dashboard() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading) return <p>{t('common.loading')}</p>;

  return (
    <Layout>
      {isModuleEnabled('superset') &&
      hasPermission('dashboard:read') &&
      isMemberOfTeamOrOrg ? (
        <>
          <TopBar />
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
