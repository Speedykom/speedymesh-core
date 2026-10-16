import Layout from '@/common/components/layout/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import {
  useGetTeamsOfOrganizationAdminQuery,
  useGetRealmRoleOfUserQuery,
} from '@/modules/admin/admin';
import { Unauthorized } from '@/common/components/ui/Unauth';
import { useTranslation } from 'react-i18next';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { isModuleEnabled } from '@/common/utils/modules';
import { useDataspaceRoleControls } from '@/modules/dataspace/components/useDataspaceRoleControls';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetTeamsOfOrganizationAdminQuery({});
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isOrganizationAdmin = roleData?.user_data.role === 'organization_admin';
  // The organization admin gives the Dataspace User role to team admins, in the
  // Teams table, and handles their own Dataspace Manager role under it, on
  // deployments that have the dataspace module.
  const dataspaceRoles = useDataspaceRoleControls(
    data?.organization_id || '',
    isOrganizationAdmin && isModuleEnabled('dataspace')
  );

  if (!roleLoading && !isOrganizationAdmin) {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      <div>
        <PageHeading
          title={t('teamsPage.title')}
          subtitle={t('teamsPage.subtitle')}
        />

        {roleLoading ? (
          <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : (
          <TeamManagement
            teams={data?.teams || []}
            organization_name={data?.organization_name || ''}
            isLoading={isLoading}
            extraColumns={dataspaceRoles.extraColumns}
            belowTable={dataspaceRoles.belowTable}
          />
        )}
      </div>
    </Layout>
  );
}
