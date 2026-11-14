import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_MEMBER_ROLES } from '@/modules/dataspace/roles';
import AuditView from '@/modules/dataspace/views/AuditView';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function AuditPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_MEMBER_ROLES}>
        <AuditView />
      </DataspacePageGate>
    </Layout>
  );
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
