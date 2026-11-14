import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MANAGER_ROLES } from '@/modules/dataspace/roles';
import RequestsReceivedListView from '@/modules/dataspace/views/RequestsReceivedListView';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function RequestsReceivedPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MANAGER_ROLES}>
        <RequestsReceivedListView />
      </DataspacePageGate>
    </Layout>
  );
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
