import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import CatalogueView from '@/modules/dataspace/views/CatalogueView';

export default function CataloguePage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <CatalogueView />
        </>
      </ModuleGate>
    </Layout>
  );
}
