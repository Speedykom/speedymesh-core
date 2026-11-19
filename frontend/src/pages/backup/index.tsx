import { Unauthorized } from '@/common/components/ui/Unauth';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import BackupDagList from '@/modules/backup/views/list';
import { useGetUserRolesQuery } from '@modules/user/user';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { useTranslation } from 'react-i18next';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function BackupDags() {
  const { t } = useTranslation();
  const { data: rolesData, isLoading } = useGetUserRolesQuery();

  // Check if the user is a super-admin
  const isSuperAdmin = rolesData?.roles?.includes('super_admin');

  return (
    <Layout>
      <TopBar />
      {isLoading ? (
        <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      ) : isSuperAdmin ? (
        <BackupDagList />
      ) : (
        <div>
          <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
            {t('shared.limitedAccess')}
          </p>
          <Unauthorized />
        </div>
      )}
    </Layout>
  );
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('backups');
