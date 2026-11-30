import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import ReceivedRequestDetailView from '@/modules/dataspace/views/ReceivedRequestDetailView';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function ReceivedRequestDetailPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <ReceivedRequestDetailView />
      </DataspacePageGate>
    </Layout>
  );
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
