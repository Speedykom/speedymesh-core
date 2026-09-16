import Layout from '@/common/components/layout/Layout';
import { ModuleGate } from '@/common/components/ui/ModuleGate';
import { Unauthorized } from '@/common/components/ui/Unauth';
import TopBar from '@/common/components/layout/TopBar';
import PublishWizardView from '@/modules/dataspace/views/PublishWizardView';

export default function PublishPage() {
  return (
    <Layout>
      <ModuleGate module="dataspace" fallback={<Unauthorized />}>
        <>
          <TopBar />
          <PublishWizardView />
        </>
      </ModuleGate>
    </Layout>
  );
}
