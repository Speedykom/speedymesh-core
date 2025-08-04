import Layout from '@/common/components/Dashboard/Layout';
import { useGetTeamMemberOfTeamAdminQuery } from '@/modules/admin/admin';
import AddTeamMember from '@/common/components/SuperAdmin/sidebars/add-team-member';
import EditTeamMember from '@/common/components/SuperAdmin/sidebars/edit-team-member';
import TeamMemberManagement from '@/common/components/SuperAdmin/team-member-management';
import { Card } from '@tremor/react';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Building, Activity, UserPlus } from 'lucide-react';
import TopBar from '@/common/components/Dashboard/TopBar';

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

  useEffect(() => {
    if (sidebar.addMember || sidebar.editTeamMember) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [sidebar.addMember, sidebar.editTeamMember]);

  const closeSidebar = () => {
    setSidebar((prevState) => ({
      ...prevState,
      addMember: false,
    }));
  };

  const { data } = useGetTeamMemberOfTeamAdminQuery({});

  return (
    <Layout>
      <TopBar route="" />
      <div
        className={`fixed inset-y-0 right-0 z-[60] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
          sidebar.addMember ? 'translate-x-0 w-96' : 'translate-x-full w-0'
        }`}
      >
        <div className="h-full overflow-y-auto">
          <AddTeamMember 
            id={data?.team.id ?? ''} 
            closeSidebar={closeSidebar} 
            sidebar={sidebar.addMember}
           />
        </div>
      </div>

      <div
        className={`fixed inset-y-0 right-0 z-[60] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
          sidebar.editTeamMember ? 'translate-x-0 w-96' : 'translate-x-full w-0'
        }`}
      >
        <div className="h-full overflow-y-auto">
          <EditTeamMember />
        </div>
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
          className="fixed inset-0 bg-black bg-opacity-50 z-[55] transition-opacity duration-300"
        />
      )}

      <div className="p-6 max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-primary/80 bg-clip-text text-transparent">
            {t('teamDetails.teamDetails')}
          </h1>
          <p className="text-gray-600 mt-2 text-lg">
            Manage your team and members
          </p>
        </div>

        <div className="flex flex-row items-center justify-between mb-6">
          <div className="text-xl font-semibold text-primary">
            {t('teamDetails.teamDetailsHeader')}
          </div>
          <button
            onClick={() => {
              window.scrollTo({ top: 0, behavior: 'smooth' });
              setSidebar((e) => ({ ...e, addMember: true }));
            }}
            className="inline-flex items-center px-4 py-2 bg-primary text-white font-medium rounded-lg hover:bg-primary/90 transition-all duration-200 shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <UserPlus size={16} className="mr-2" />
            {t('teamDetails.addMemberBtn')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('teamDetails.teamAdminLabel')}
                </div>
                <div className="font-bold text-primary text-xl break-words">
                  {data?.team?.attributes.team_admin[0] || 'Loading...'}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <Users className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>

          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('teamDetails.teamNameLabel')}
                </div>
                <div className="font-bold text-primary text-xl break-words">
                  {data?.team.name || 'Loading...'}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <Building className="w-6 h-6 text-white" />
              </div>
            </div>
          </Card>

          <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-gray-600 font-medium text-sm mb-2">
                  {t('teamDetails.activeMembersLabel')}
                </div>
                <div className="font-bold text-primary text-xl">
                  {data?.members.length || 0}
                </div>
              </div>
              <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
                <Activity className="w-6 h-6 text-white" />
              </div>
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
      </div>
    </Layout>
  );
}

export default TeamViewOfTeamAdmin;
