import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MANAGER_ROLES } from '@/modules/dataspace/roles';
import RequestsReceivedListView from '@/modules/dataspace/views/RequestsReceivedListView';

export default function RequestsReceivedPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MANAGER_ROLES}>
        <RequestsReceivedListView />
      </DataspacePageGate>
    </Layout>
  );
}
