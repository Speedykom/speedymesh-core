import Layout from '@/common/components/Dashboard/Layout';
import OrganizationList from '@/common/components/SuperAdmin/orgs-list';
import { useTranslation } from 'react-i18next';

export default function AdminsIndex() {
  const { t } = useTranslation();
  return (
    <Layout>
      <h1 className="font-bold text-3xl text-accent">
        {t('adminsManagement.adminsManagementHeader')}
      </h1>
      <OrganizationList />
    </Layout>
  );
}
