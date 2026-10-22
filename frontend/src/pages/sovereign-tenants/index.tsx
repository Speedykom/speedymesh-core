import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import SovereignTenantsList from '@/common/components/SuperAdmin/sovereign-tenants-list';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function SovereignTenantsPage() {
  const { data: roleData, isLoading } = useGetRealmRoleOfUserQuery();
  const currentUserRole = roleData?.user_data?.role ?? '';

  if (roleData && currentUserRole !== 'super_admin') {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      {!isLoading && <SovereignTenantsList />}
    </Layout>
  );
}

// 404 when the dataspace is off, like its sidebar entry is hidden.
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
