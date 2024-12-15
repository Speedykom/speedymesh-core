import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import OrganizationList from '@/common/components/SuperAdmin/orgs-list';
import { usePermission } from '@/common/hooks/use-permission';
import { useTranslation } from 'react-i18next';

export default function OrganizationsIndex() {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('organization:read') ? (
        <>
          <h1 className="font-bold text-3xl text-accent">
            {t('adminsManagement.adminsManagementHeader')}
          </h1>
          <OrganizationList />
        </>
      ) : (
        <>
          <Unauthorized />
        </>
      )}
    </Layout>
  );
}
