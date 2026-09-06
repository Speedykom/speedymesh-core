import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import AuditView from '@/modules/dataspace/views/AuditView';

export default function AuditPage() {
  return (
    <Layout>
      <TopBar />
      <AuditView />
    </Layout>
  );
}
