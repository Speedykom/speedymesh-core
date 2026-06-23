import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import { MyPipelines } from '@/modules/pipeline/views/list';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';

export default function Hops() {
  const { hasPermission } = usePermission();
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';

  return (
    <Layout>
      {hasPermission('pipeline:read') && !isSuperAdmin ? (
        <>
          <TopBar />
          <MyPipelines />
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
