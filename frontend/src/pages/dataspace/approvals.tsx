import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { Loading } from '@/common/components/ui/Loading';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import ApprovalsView from '@/modules/dataspace/views/ApprovalsView';

export default function ApprovalsPage() {
  const { data: roleData, isLoading } = useGetRealmRoleOfUserQuery();
  const isOrganizationAdmin = roleData?.user_data.role === 'organization_admin';

  if (isLoading) {
    return (
      <Layout>
        <TopBar />
        <Loading />
      </Layout>
    );
  }

  if (!isOrganizationAdmin) {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      <ApprovalsView />
    </Layout>
  );
}
