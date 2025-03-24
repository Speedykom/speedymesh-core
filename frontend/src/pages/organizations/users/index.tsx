import Layout from '@/common/components/Dashboard/Layout';
import { useGetTeamMemberOfTeamAdminQuery } from '@/modules/admin/admin';
import AddTeamMember from '@/common/components/SuperAdmin/sidebars/add-team-member';
import EditTeamMember from '@/common/components/SuperAdmin/sidebars/edit-team-member';
import TeamMemberManagement from '@/common/components/SuperAdmin/team-member-management';
import { Card } from '@tremor/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

function TeamViewOfTeamAdmin() {
  const { t } = useTranslation();

  const [sidebar, setSidebar] = useState<{
    addMember: boolean;
    deleteMember: boolean;
    editTeamMember: boolean;
  }>({
    editTeamMember: false,
    addMember: false,
    deleteMember: false,
  });
  const closeSidebar = () => {
    setSidebar((prevState) => ({
      ...prevState,
      addMember: false,
    }));
  };

  const { data } = useGetTeamMemberOfTeamAdminQuery({});
  return (
    <Layout>
      <div
        className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${
          sidebar.addMember
            ? 'w-[340px] h-screen translate-x-0'
            : 'w-0 h-0 translate-x-full'
        }`}
      >
        <AddTeamMember id={data?.team.id ?? ''} closeSidebar={closeSidebar} />
      </div>
      <div
        className={`overflow-x-hidden bg-white absolute top-16 right-0 z-40 transform transition-transform duration-300 ease-in-out ${
          sidebar.editTeamMember
            ? 'w-[340px] h-screen translate-x-0'
            : 'w-0 h-0 translate-x-full'
        }`}
      >
        <EditTeamMember />
      </div>
      {(sidebar.addMember || sidebar.editTeamMember) && (
        <div
          onClick={() =>
            setSidebar(() => ({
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
      <div className="flex flex-wrap gap-4 my-7 max-w-[900px]">
        <Card className="p-4 flex flex-col items-center justify-center border-dashed border-gray-300 border-[2px] w-full sm:w-[calc(33%-1rem)] min-h-[150px]">
          <div className="text-gray-500 font-light text-center text-sm sm:text-lg">
            {t('teamDetails.teamAdminLabel')}
          </div>
          <div className="font-bold text-accent text-base sm:text-xl text-center whitespace-normal break-words">
            {data?.team?.attributes.team_admin[0]}
          </div>
        </Card>
        <Card className="p-4 flex flex-col items-center justify-center border-dashed border-gray-300 border-[2px] w-full sm:w-[calc(33%-1rem)] min-h-[150px]">
          <div className="text-gray-500 font-light text-center text-sm sm:text-lg">
            {t('teamDetails.teamNameLabel')}
          </div>
          <div className="font-bold text-accent text-base sm:text-xl text-center whitespace-normal break-words">
            {data?.team.name}
          </div>
        </Card>
        <Card className="p-4 flex flex-col items-center justify-center border-dashed border-gray-300 border-[2px] w-full sm:w-[calc(33%-1rem)] min-h-[150px]">
          <div className="text-gray-500 font-light text-center text-sm sm:text-lg">
            {t('teamDetails.activeMembersLabel')}
          </div>
          <div className="font-bold text-accent text-base sm:text-xl text-center whitespace-normal break-words">
            {data?.members.length}
          </div>
        </Card>
      </div>
      {data && (
        <TeamMemberManagement
          sidebar={sidebar}
          setSidebar={setSidebar}
          data={data}
          teamAdmin={data?.team?.attributes.team_admin[0]}
        />
      )}
    </Layout>
  );
}

export default TeamViewOfTeamAdmin;
