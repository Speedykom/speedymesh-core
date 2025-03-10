import Layout from '@/common/components/Dashboard/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { useGetTeamsOfOrganizationAdminQuery } from '@/modules/admin/admin';
import { Card } from '@tremor/react';
import { useTranslation } from 'react-i18next';

export default function OrganizationDetails() {
  const { t } = useTranslation();
  const { data } = useGetTeamsOfOrganizationAdminQuery({});
  return (
    <Layout>
      <div className="flex flex-row gap-x-2 justify-between py-3">
        <div className="font-bold text-xl text-accent">
          {t('organizationDetails.orgDetailsHeader')}
        </div>
      </div>
      <div className="flex flex-row gap-x-2 my-7 max-w-5xl">
        <Card className="py-1 flex flex-col my-auto h-28 border-dashed border-gray-300 border-[2px] items-center justify-center gap-x-2">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.orgAdminLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {data?.user.full_name}
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.orgNameLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {data?.organization_name}
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.activeTeamsLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            {data?.teams_count}
          </div>
        </Card>
      </div>
      <TeamManagement
        teams={data?.teams || []}
        organization_name={data?.organization_name}
      />
    </Layout>
  );
}
