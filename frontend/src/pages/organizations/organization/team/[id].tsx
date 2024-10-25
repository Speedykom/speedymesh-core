import Layout from '@/common/components/Dashboard/Layout';
import AddTeamMember from '@/common/components/SuperAdmin/sidebars/add-team-member';
import EditTeam from '@/common/components/SuperAdmin/sidebars/edit-team';
import EditTeamMember from '@/common/components/SuperAdmin/sidebars/edit-team-member';
import TeamMemberManagement from '@/common/components/SuperAdmin/team-member-management';
import { Card } from '@tremor/react';
import Image from 'next/image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

function TeamDetailsPage() {
  const { t } = useTranslation();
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
  return (
    <Layout>
      <div
        className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${sidebar.addMember ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
      >
        <AddTeamMember />
      </div>
      <div
        className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${sidebar.editTeamMember ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
      >
        <EditTeamMember />
      </div>
      <div
        className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${sidebar.editTeam ? 'w-[340px] h-screen translate-x-0' : 'w-0 h-0 translate-x-full'}`}
      >
        <EditTeam />
      </div>
      {(sidebar.addMember === true ||
        sidebar.editTeam === true ||
        sidebar.editTeamMember === true) && (
        <div
          onClick={() =>
            setSidebar(() => ({
              editTeam: false,
              addMember: false,
              deleteMember: false,
              editTeamMember: false,
            }))
          }
          className="fixed inset-0 bg-black bg-opacity-30 z-30"
        ></div>
      )}
      <div className="font-semibold text-2xl my-10">
        {t('teamDetails.teamDetails')}
      </div>
      <div className="flex flex-row gap-x-2 justify-between my-2">
        <div className="font-semibold text-xl">
          {t('teamDetails.teamDetailsHeader')}
        </div>
        <div className="space-x-2">
          <button
            className="text-primary font-medium underline"
            onClick={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              setSidebar((e) => ({ ...e, editTeam: true }));
            }}
          >
            {t('teamDetails.editTeamBtn')}
          </button>
          <button
            onClick={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              setSidebar((e) => ({ ...e, addMember: true }));
            }}
            className="text-primary font-medium underline"
          >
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
      </div>
      <TeamMemberManagement setSidebar={setSidebar} />
    </Layout>
  );
}

export default TeamDetailsPage;
