import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import PublicationDetailView from '@/modules/dataspace/views/PublicationDetailView';

export default function PublicationDetailPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <PublicationDetailView />
      </DataspacePageGate>
    </Layout>
  );
}
