import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import PublicationDetailView from '@/modules/dataspace/views/PublicationDetailView';

export default function PublicationDetailPage() {
  return (
    <Layout>
      <TopBar />
      <PublicationDetailView />
    </Layout>
  );
}
