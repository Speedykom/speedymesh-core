import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import CatalogueAssetDetailView from '@/modules/dataspace/views/CatalogueAssetDetailView';

export default function CatalogueAssetDetailPage() {
  return (
    <Layout>
      <TopBar />
      <CatalogueAssetDetailView />
    </Layout>
  );
}
