import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import { usePermission } from '@/common/hooks/use-permission';
import DataProductList from '@/modules/data-product/views/list';
import { useMeQuery } from '@modules/auth/auth';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useTranslation } from 'react-i18next';

export default function DataProducts() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { data: userData, isLoading } = useMeQuery('');
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';

  // Check team or organization membership
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  if (isLoading || roleLoading) return <p>{t('common.loading')}</p>;

  return (
    <Layout>
      {hasPermission('data-product:read') &&
      isMemberOfTeamOrOrg &&
      !isSuperAdmin ? (
        <>
          <TopBar />
          <DataProductList />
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
  );
}
