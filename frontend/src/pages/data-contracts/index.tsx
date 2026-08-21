import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import DataContractList from '@/modules/data-contract/views/list';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { SearchProvider } from '@/common/contexts/SearchContext';
import { Loading } from '@/common/components/ui/Loading';

export default function DataContracts() {
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading || roleLoading) return <Loading />;

  return (
    <SearchProvider>
      <Layout>
        {hasPermission('data-contract:read') &&
        isMemberOfTeamOrOrg &&
        !isSuperAdmin ? (
          <>
            <TopBar />
            <DataContractList />
          </>
        ) : (
          <div>
            {!isMemberOfTeamOrOrg && (
              <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
                Some elements may not be visible due to limited access. You are
                not assigned to any organization or team!
              </p>
            )}
            <Unauthorized />
          </div>
        )}
      </Layout>
    </SearchProvider>
  );
}
