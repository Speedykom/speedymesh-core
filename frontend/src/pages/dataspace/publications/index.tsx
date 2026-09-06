import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import PublicationsListView from '@/modules/dataspace/views/PublicationsListView';

export default function PublicationsPage() {
  return (
    <Layout>
      <TopBar />
      <PublicationsListView />
    </Layout>
  );
}
