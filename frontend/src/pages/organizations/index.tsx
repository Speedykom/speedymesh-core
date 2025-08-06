import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';
import TopBar from '@/common/components/Dashboard/TopBar';
import OrganizationList from '@/common/components/SuperAdmin/orgs-list';

export default function OrganizationsIndex() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();

  return (
    <Layout>
      {hasPermission('organization:read') ? (
        <>
          <TopBar route="" />
          <div className="pt-20 px-6">
            <div className="max-w-7xl mx-auto">
              <div className="mb-8">
                <h1 className="font-bold text-4xl bg-primary py-1 bg-clip-text text-transparent">
                  {t('adminsManagement.adminsManagementHeader')}
                </h1>
                <p className="text-gray-600 mt-2 text-lg">
                  {t('adminsManagement.manageOrganizationsDescription')}
                </p>
              </div>
              <OrganizationList />
            </div>
          </div>
        </>
      ) : (
        <>
          <Unauthorized />
        </>
      )}
    </Layout>
  );
}
