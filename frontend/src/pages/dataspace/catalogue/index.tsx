import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import CatalogueView from '@/modules/dataspace/views/CatalogueView';

export default function CataloguePage() {
  return (
    <Layout>
      <TopBar />
      <CatalogueView />
    </Layout>
  );
}
