import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import BackupDagList from '@/modules/backup/views/list';
import { useTranslation } from 'react-i18next';
import { useGetUserRolesQuery } from '@modules/user/user';

export default function BackupDags() {
  const { t } = useTranslation();
  const { data: rolesData, isLoading } = useGetUserRolesQuery();

  if (isLoading) return <p>{t('common.loading')}</p>;

  // Check if the user is a super-admin
  const isSuperAdmin = rolesData?.roles?.includes('super_admin');

  return (
    <Layout>
      {isSuperAdmin ? (
        <BackupDagList />
      ) : (
        <div>
          <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
            Some elements may not be visible due to limited access.
          </p>
          <Unauthorized />
        </div>
      )}
    </Layout>
  );
}
