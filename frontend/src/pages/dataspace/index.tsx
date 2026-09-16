import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import OverviewView from '@/modules/dataspace/views/OverviewView';

export default function DataspaceOverviewPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <OverviewView />
        </>
      </ModuleGate>
    </Layout>
  );
}
