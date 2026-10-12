import Layout from '@/common/components/layout/Layout';
import { DataspacePageGate } from '@/modules/dataspace/components/DataspacePageGate';
import { DATASPACE_TEAM_REVIEW_ROLES } from '@/modules/dataspace/roles';
import TeamApprovalsView from '@/modules/dataspace/views/TeamApprovalsView';

export default function TeamApprovalsPage() {
  return (
    <Layout>
      <DataspacePageGate allowedRoles={DATASPACE_TEAM_REVIEW_ROLES}>
        <TeamApprovalsView />
      </DataspacePageGate>
    </Layout>
  );
}
