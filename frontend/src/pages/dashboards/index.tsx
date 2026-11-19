import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { NotFound } from '@/common/components/ui/NotFound';
import { MembershipRequired } from '@/common/components/ui/MembershipRequired';
import { usePermission } from '@/common/hooks/use-permission';
import { DashboardList } from '@/modules/superset/views/List';
import { useMeQuery } from '@modules/auth/auth';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

export default function Dashboard() {
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;

  return (
    <Layout>
      {isLoading ? (
        <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      ) : hasPermission('dashboard:read') && isMemberOfTeamOrOrg ? (
        <ModuleGate module="dashboards" fallback={<NotFound />}>
          <>
            <TopBar />
            <DashboardList />
          </>
        </ModuleGate>
      ) : !isMemberOfTeamOrOrg ? (
        <MembershipRequired />
      ) : (
        <NotFound />
      )}
    </Layout>
  );
}
