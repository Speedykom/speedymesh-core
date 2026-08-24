import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import { HopUI } from '@/modules/pipeline/views/HopUI';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useRouter } from 'next/router';

export default function Pipeline() {
  const router = useRouter();
  const { hasPermission } = usePermission();
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';
  const { name } = router.query as { name: string };

  if (roleLoading) return null;

  return (
    <Layout>
      {hasPermission('pipeline:read') && !isSuperAdmin && name ? (
        <>
          <TopBar />
          <HopUI name={name} />
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
