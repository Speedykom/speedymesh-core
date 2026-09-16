import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import CatalogueAssetDetailView from '@/modules/dataspace/views/CatalogueAssetDetailView';

export default function CatalogueAssetDetailPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <CatalogueAssetDetailView />
        </>
      </ModuleGate>
    </Layout>
  );
}
