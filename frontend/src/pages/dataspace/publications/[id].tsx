import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import PublicationDetailView from '@/modules/dataspace/views/PublicationDetailView';

export default function PublicationDetailPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <PublicationDetailView />
        </>
      </ModuleGate>
    </Layout>
  );
}
