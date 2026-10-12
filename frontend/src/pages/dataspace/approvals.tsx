import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MANAGER_ROLES } from '@/modules/dataspace/roles';
import ApprovalsView from '@/modules/dataspace/views/ApprovalsView';

export default function ApprovalsPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MANAGER_ROLES}>
        <ApprovalsView />
      </DataspacePageGate>
    </Layout>
  );
}
