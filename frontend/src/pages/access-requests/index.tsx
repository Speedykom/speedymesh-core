import { MembershipRequired } from '@/common/components/ui/MembershipRequired';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { useMeQuery } from '@/modules/auth/auth';
import AccessRequestsList from '@/modules/access-request/views/list';
import { PageLoader } from '@/common/components/ui/PageLoader';

export default function AccessRequests() {
  const { data: userData, isLoading } = useMeQuery('');

  const isMemberOfTeamOrOrg = userData?.team_org_membership;

  return (
    <>
      <TopBar />
      <Layout>
        {isLoading ? (
          <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : isMemberOfTeamOrOrg ? (
          <AccessRequestsList />
        ) : (
          <MembershipRequired />
        )}
      </Layout>
    </>
  );
}
