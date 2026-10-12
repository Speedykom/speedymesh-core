import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import OverviewView from '@/modules/dataspace/views/OverviewView';

export default function DataspaceOverviewPage() {
  return (
    <Layout>
      <DataspacePageGate>
        <OverviewView />
      </DataspacePageGate>
    </Layout>
  );
}
