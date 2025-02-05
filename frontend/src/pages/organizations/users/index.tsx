import { Unauthorized } from '@/common/components/common/unauth';
import Layout from '@/common/components/Dashboard/Layout';
import TeamMemberManagement from '@/common/components/SuperAdmin/team-member-management';
import { usePermission } from '@/common/hooks/use-permission';
// import { Card } from '@tremor/react';
// import Image from 'next/image';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function TeamPageIndex() {
  const { t } = useTranslation();
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [sidebar, setSidebar] = useState<{
    editTeam: boolean;
    addMember: boolean;
    deleteMember: boolean;
    editTeamMember: boolean;
  }>({
    editTeam: false,
    editTeamMember: false,
    addMember: false,
    deleteMember: false,
  });
  const { hasPermission } = usePermission();
  return (
    <Layout>
      {hasPermission('users:delete') ? (
        <>
          <div className="font-semibold text-2xl my-10">
            {t('teamDetails.teamDetails')}
          </div>
          {/* <div className="flex flex-row gap-x-2 justify-between my-2">
        <div className="font-semibold text-xl">
          {t('teamDetails.teamDetailsHeader')}
        </div>
        <div className="space-x-2">
          <button className="text-primary font-medium underline">
            {t('teamDetails.editTeamBtn')}
          </button>
          <button className="text-primary font-medium underline">
            {t('teamDetails.addMemberBtn')}
          </button>
        </div>
      </div>
      <div className="flex flex-row gap-x-2 my-7 max-w-[750px]">
        <Card className="py-1 flex flex-row my-auto h-28 border-dashed border-gray-300 border-[2px] items-center gap-x-2">
          <Image src="/dummy-prp/p1.png" alt="" height={50} width={50} />
          <div className="flex flex-col">
            <div className="text-gray-500 font-light text-center text-base">
              {t('teamDetails.teamAdminLabel')}
            </div>
            <div className="font-bold text-xl text-accent text-center whitespace-nowrap">
              Foulen Fouleni
            </div>
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('teamDetails.teamNameLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">
            Team XY
          </div>
        </Card>
        <Card className="h-28 flex-col justify-center border-dashed border-gray-300 border-[2px]">
          <div className="text-gray-500 font-light text-center text-lg">
            {t('teamDetails.activeMembersLabel')}
          </div>
          <div className="font-bold text-2xl text-accent text-center">200</div>
        </Card>
      </div> */}
          <TeamMemberManagement setSidebar={setSidebar} />
        </>
      ) : (
        <Unauthorized />
      )}
    </Layout>
  );
}
