import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import MyRequestsListView from '@/modules/dataspace/views/MyRequestsListView';

export default function MyRequestsPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <MyRequestsListView />
        </>
      </ModuleGate>
    </Layout>
  );
}
