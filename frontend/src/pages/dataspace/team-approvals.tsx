import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_TEAM_REVIEW_ROLES } from '@/modules/dataspace/roles';
import TeamApprovalsView from '@/modules/dataspace/views/TeamApprovalsView';
import { notFoundUnlessModuleEnabled } from '@/common/utils/modules';

export default function TeamApprovalsPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_TEAM_REVIEW_ROLES}>
        <TeamApprovalsView />
      </DataspacePageGate>
    </Layout>
  );
}

// 404 while the module is off. The store registers no API for a module
// that is off, so this page must never mount then (SPEED-1956).
export const getServerSideProps = notFoundUnlessModuleEnabled('dataspace');
