import Layout from '@/common/components/Dashboard/Layout';
import AdminsList from '@/common/components/SuperAdmin/admins-list';
import { useTranslation } from 'react-i18next';

export default function AdminsIndex() {
  const { t } = useTranslation();
  return (
    <Layout>
      <h1 className="font-bold text-3xl text-accent">
        {t('adminsManagement.adminsManagementHeader')}
      </h1>
      <AdminsList />
    </Layout>
  );
}
