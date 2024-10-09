import Layout from '@/common/components/Dashboard/Layout';
import RequestList from '@/common/components/SuperAdmin/request-list';
import { useTranslation } from 'react-i18next';

export default function RequestsPage() {
  const { t } = useTranslation();
  return (
    <Layout>
      <h1 className="font-bold text-3xl text-accent">
        {t('requestList.accessManagementHeader')}
      </h1>
      <RequestList />
    </Layout>
  );
}
