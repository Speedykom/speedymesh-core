import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import CatalogueView from '@/modules/dataspace/views/CatalogueView';

export default function CataloguePage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <CatalogueView />
      </DataspacePageGate>
    </Layout>
  );
}
