import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { Loading } from '@/common/components/ui/Loading';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import TeamApprovalsView from '@/modules/dataspace/views/TeamApprovalsView';

export default function TeamApprovalsPage() {
  const { data: roleData, isLoading } = useGetRealmRoleOfUserQuery();
  const isTeamAdmin = roleData?.user_data.role === 'team_admin';

  if (isLoading) {
    return (
      <Layout>
        <TopBar />
        <Loading />
      </Layout>
    );
  }

  if (!isTeamAdmin) {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      <TeamApprovalsView />
    </Layout>
  );
}
