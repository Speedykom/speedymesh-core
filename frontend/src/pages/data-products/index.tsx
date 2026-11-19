import { NotFound } from '@/common/components/ui/NotFound';
import { MembershipRequired } from '@/common/components/ui/MembershipRequired';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import DataProductList from '@/modules/data-product/views/list';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { Loading } from '@/common/components/ui/Loading';

export default function DataProducts() {
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading || roleLoading) return <Loading />;

  return (
    <Layout>
      {hasPermission('data-product:read') &&
      isMemberOfTeamOrOrg &&
      !isSuperAdmin ? (
        <>
          <TopBar />
          <DataProductList />
        </>
      ) : !isMemberOfTeamOrOrg ? (
        <MembershipRequired />
      ) : (
        <NotFound />
      )}
    </Layout>
  );
}
