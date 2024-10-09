import Layout from '@/common/components/Dashboard/Layout';
import TeamManagement from '@/common/components/SuperAdmin/team-management';
import { Card } from '@tremor/react';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';

export default function OrganizationsIndexPage() {
  const { t } = useTranslation();
  return (
    <Layout>
      <div className="flex flex-row gap-x-2 justify-between py-3">
        <div className="font-bold text-xl text-accent">
          {t('organizationDetails.orgDetailsHeader')}
        </div>
        <button className="text-primary font-medium underline text-sm">
          {t('organizationDetails.addTeamBtn')}
        </button>
      </div>
      <div className="flex flex-row gap-x-2 my-7">
        <Card className="py-1 flex flex-row my-auto h-28 border-dashed border-gray-300 border-[2px] items-center gap-x-2">
          <Image src="/dummy-prp/p2.png" alt="" height={50} width={50} />
          <div className="flex flex-col">
            <div className="text-gray-500 font-light text-center text-lg">
              {t('organizationDetails.orgAdminLabel')}
            </div>
            <div className="font-bold text-2xl text-accent text-center">
              John Doe
            </div>
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.orgNameLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            Tunisia
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.activeTeamsLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">200</div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('organizationDetails.teamMembersLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            1.000
          </div>
        </Card>
      </div>
      <TeamManagement />
    </Layout>
  );
}
