import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import OverviewView from '@/modules/dataspace/views/OverviewView';

export default function DataspaceOverviewPage() {
  return (
    <Layout>
      <TopBar />
      <OverviewView />
    </Layout>
  );
}
