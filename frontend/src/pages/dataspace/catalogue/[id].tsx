import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import CatalogueAssetDetailView from '@/modules/dataspace/views/CatalogueAssetDetailView';

export default function CatalogueAssetDetailPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <CatalogueAssetDetailView />
      </DataspacePageGate>
    </Layout>
  );
}
