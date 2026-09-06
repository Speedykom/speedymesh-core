import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import PublishWizardView from '@/modules/dataspace/views/PublishWizardView';

export default function PublishPage() {
  return (
    <Layout>
      <TopBar />
      <PublishWizardView />
    </Layout>
  );
}
