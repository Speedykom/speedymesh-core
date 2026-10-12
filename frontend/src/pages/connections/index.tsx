import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import ConnectionsList from '@/modules/connection/views/list';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';

export default function Connections() {
  const { hasPermission } = usePermission();
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';

  if (roleLoading) return null;

  return (
    <Layout>
      {hasPermission('pipeline:read') && !isSuperAdmin ? (
        <>
          <TopBar />
          <ConnectionsList />
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
