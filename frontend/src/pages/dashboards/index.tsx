import Layout from '@/common/components/Dashboard/Layout';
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
  if (isLoading) return <p>{t('loading')}</p>;

  return (
    <Layout>
      {hasPermission('dashboard:read') && isMemberOfTeamOrOrg ? (
        <DashboardList />
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
