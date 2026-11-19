import { NotFound } from '@/common/components/ui/NotFound';
import { MembershipRequired } from '@/common/components/ui/MembershipRequired';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import { ChartList } from '@/modules/superset/views/ListChart';
import { useMeQuery } from '@modules/auth/auth';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ModuleGate } from '@/common/components/ui/ModuleGate';

export default function Charts() {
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
      ) : hasPermission('chart:read') && isMemberOfTeamOrOrg ? (
        <ModuleGate module="charts" fallback={<NotFound />}>
          <>
            <TopBar />
            <ChartList />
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
