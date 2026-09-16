import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import PublicationsListView from '@/modules/dataspace/views/PublicationsListView';

export default function PublicationsPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <PublicationsListView />
        </>
      </ModuleGate>
    </Layout>
  );
}
