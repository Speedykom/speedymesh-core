import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import MyRequestsListView from '@/modules/dataspace/views/MyRequestsListView';

export default function MyRequestsPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <MyRequestsListView />
      </DataspacePageGate>
    </Layout>
  );
}
