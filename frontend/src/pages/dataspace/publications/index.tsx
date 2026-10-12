import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import PublicationsListView from '@/modules/dataspace/views/PublicationsListView';

export default function PublicationsPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <PublicationsListView />
      </DataspacePageGate>
    </Layout>
  );
}
