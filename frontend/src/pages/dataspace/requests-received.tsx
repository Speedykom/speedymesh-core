import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import RequestsReceivedListView from '@/modules/dataspace/views/RequestsReceivedListView';

export default function RequestsReceivedPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <RequestsReceivedListView />
        </>
      </ModuleGate>
    </Layout>
  );
}
