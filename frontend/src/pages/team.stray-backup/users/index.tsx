import Layout from '@/common/components/layout/Layout';
import { useGetTeamMemberOfTeamAdminQuery } from '@/modules/admin/admin';
import AddTeamMember from '@/common/components/SuperAdmin/sidebars/add-team-member';
import EditTeamMember from '@/common/components/SuperAdmin/sidebars/edit-team-member';
import TeamMemberManagement from '@/common/components/SuperAdmin/team-member-management';
import { Card } from '@tremor/react';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Building, Activity, UserPlus } from 'lucide-react';
import TopBar from '@/common/components/layout/TopBar';

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
}) {
  return (
    <Card className="p-6 border border-gray-200 rounded-xl shadow-md hover:shadow-lg transition-shadow duration-200 bg-gradient-to-br from-primary/5 to-primary/10">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-gray-600 font-medium text-sm mb-2">{label}</div>
          <div className="font-bold text-primary text-xl break-words">
            {value}
          </div>
        </div>
        <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center flex-shrink-0">
          {icon}
        </div>
      </div>
    </Card>
  );
}

function TeamViewOfTeamAdmin() {
  const { t } = useTranslation();
  const [activeSidebar, setActiveSidebar] = useState<
    'add' | 'edit' | 'delete' | null
  >(null);
  const closeSidebar = () => setActiveSidebar(null);
  const openAddMember = () => setActiveSidebar('add');

  useEffect(() => {
    if (activeSidebar === 'edit') {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [activeSidebar]);

  const { data, isLoading, isError } = useGetTeamMemberOfTeamAdminQuery({});
  if (isLoading) return <div>Loading...</div>;
  if (isError) return <div>Something went wrong.</div>;

  return (
    <Layout>
      <TopBar route="" />

      <AddTeamMember
        isOpen={activeSidebar === 'add'}
        onClose={closeSidebar}
        id={data?.team?.id ?? ''}
      />

      <div
        className={`fixed inset-y-0 right-0 z-[60] bg-white shadow-2xl border-l border-gray-200 transform transition-transform duration-300 ease-in-out ${
          activeSidebar === 'edit'
            ? 'translate-x-0 w-96'
            : 'translate-x-full w-0'
        }`}
      >
        <div className="h-full overflow-y-auto">
          <EditTeamMember />
        </div>
      </div>

      {activeSidebar === 'edit' && (
        <div
          onClick={() => closeSidebar()}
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
              openAddMember();
            }}
            className="inline-flex items-center px-4 py-2 bg-primary text-white font-medium rounded-lg hover:bg-primary/90 transition-all duration-200 shadow-md hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          >
            <UserPlus size={16} className="mr-2" />
            {t('teamDetails.addMemberBtn')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          {[
            {
              label: t('teamDetails.teamAdminLabel'),
              value: data?.team?.attributes?.team_admin?.[0] || 'Loading...',
              icon: <Users className="w-6 h-6 text-white" />,
            },
            {
              label: t('teamDetails.teamNameLabel'),
              value: data?.team?.name || 'Loading...',
              icon: <Building className="w-6 h-6 text-white" />,
            },
            {
              label: t('teamDetails.activeMembersLabel'),
              value: data?.members?.length || 0,
              icon: <Activity className="w-6 h-6 text-white" />,
            },
          ].map((card, i) => (
            <StatCard key={i} {...card} />
          ))}
        </div>

        {data && (
          <TeamMemberManagement
            activeSidebar={activeSidebar}
            setActiveSidebar={setActiveSidebar}
            data={data}
            teamAdmin={data?.team?.attributes?.team_admin?.[0]}
          />
        )}
      </div>
    </Layout>
  );
}

export default TeamViewOfTeamAdmin;
