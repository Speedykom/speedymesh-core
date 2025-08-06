import {
  useListUsersWithTeamRolesQuery,
  useUpdateTeamMutation,
  useListTeamQuery,
} from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { X, ChevronDown } from 'lucide-react';

export default function EditTeamSidebar({
  setEditSidebar,
  sidebar,
  selectedTeam,
}: {
  setEditSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  sidebar: boolean;
  selectedTeam: string | null;
}) {
  const { t } = useTranslation();
  const [updateTeam, { isLoading }] = useUpdateTeamMutation();
  const { data: teamData } = useListTeamQuery(selectedTeam ?? '');
  const { data: usersResponse, isLoading: isUsersLoading } =
    useListUsersWithTeamRolesQuery();
  const users = usersResponse?.users || [];

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    setValue,
  } = useForm();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState(
    t('EditTeamSidebar.selectUser')
  );
  const [userId, setUserId] = useState('');

  const toggleDropdown = () => setIsOpen(!isOpen);

  const handleUserSelect = (user: { id?: string; username?: string }) => {
    if (!user.id || !user.username) return;
    setSelectedUser(user.username);
    setUserId(user.id);
    setIsOpen(false);
    setSearchQuery('');
  };

  const filteredUsers =
    Array.isArray(users) && !isUsersLoading
      ? users.filter((user: any) =>
          user.username?.toLowerCase().includes(searchQuery.toLowerCase())
        )
      : [];

  useEffect(() => {
    if (teamData && teamData.team) {
      const { name, attributes } = teamData.team;
      setValue('teamName', name);
      const adminUsername =
        attributes?.team_admin?.[1] || t('EditTeamSidebar.selectUser');
      const adminId = attributes?.team_admin?.[3] || '';
      setSelectedUser(adminUsername);
      setUserId(adminId);
    }
  }, [teamData, setValue, t, sidebar]);

  async function onSubmit(data: any) {
    try {
      if (!userId) {
        alert(t('EditTeamSidebar.userRequired'));
        return;
      }
      await updateTeam({
        id: selectedTeam ?? '',
        body: {
          new_team_name: data.teamName,
          new_admin_id: userId,
        },
      }).unwrap();
      reset();
      setSelectedUser(t('EditTeamSidebar.selectUser'));
      setUserId('');
      setEditSidebar(false);
    } catch (err) {}
  }

  return (
    <div className="flex flex-col h-full z-[1000]">
      <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold text-primary">
            {t('EditTeamSidebar.editTeam')}
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            {t('EditTeamSidebar.editTeamContent')}
          </p>
        </div>
        <button
          onClick={() => setEditSidebar(false)}
          className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
        >
          <X size={20} className="text-gray-500" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 overscroll-contain">
        <form
          className="flex flex-col gap-y-6"
          onSubmit={handleSubmit(onSubmit)}
        >
          <div className="space-y-2">
            <label
              htmlFor="teamName"
              className="block text-sm font-medium text-gray-700"
            >
              {t('EditTeamSidebar.teamNLabel')}
            </label>
            <TextInput
              placeholder={t('EditTeamSidebar.teamPlaceholder') as string}
              id="teamName"
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
              {...register('teamName', {
                required: t('EditTeamSidebar.teamNameRequired'),
                minLength: {
                  value: 3,
                  message: t('EditTeamSidebar.teamNameMinLength'),
                },
              })}
            />
            {errors.teamName && (
              <span className="text-red-500 text-sm">
                {errors.teamName.message as string}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <label
              htmlFor="userSelect"
              className="block text-sm font-medium text-gray-700"
            >
              {t('EditTeamSidebar.teamAdminLabel')}
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={toggleDropdown}
                className="flex justify-between items-center w-full px-4 py-3 bg-white border border-gray-300 rounded-lg shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition-all hover:border-gray-400"
              >
                <span className="text-gray-900">
                  {selectedUser === t('EditTeamSidebar.selectUser')
                    ? t('EditTeamSidebar.selectUser')
                    : selectedUser}
                </span>
                <ChevronDown
                  className={`ml-2 h-5 w-5 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                />
              </button>
              {isOpen && (
                <div className="absolute z-20 mt-1 w-full bg-white rounded-lg shadow-lg border border-gray-200 max-h-64">
                  <div className="p-3 border-b border-gray-200">
                    <input
                      type="text"
                      placeholder={
                        t('EditTeamSidebar.searchForUsers') as string
                      }
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <ul className="max-h-48 overflow-y-auto">
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((user: any) => (
                        <li
                          key={user.id}
                          onClick={() => handleUserSelect(user)}
                          className="px-4 py-3 hover:bg-gray-50 cursor-pointer border-b border-gray-100 last:border-b-0 transition-colors"
                        >
                          <span className="text-gray-900">{user.username}</span>
                        </li>
                      ))
                    ) : searchQuery ? (
                      <li className="px-4 py-3 text-gray-500">
                        {t('EditTeamSidebar.noUsersFound')}
                      </li>
                    ) : (
                      <li className="px-4 py-3 text-gray-500">
                        {t('EditTeamSidebar.selectUser')}
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            {selectedUser === t('EditTeamSidebar.selectUser') && (
              <span className="text-red-500 text-sm">
                {t('EditTeamSidebar.userRequired')}
              </span>
            )}
          </div>
        </form>
      </div>

      <div className="p-6 border-t border-gray-200 bg-gray-50">
        <Button
          onClick={handleSubmit(onSubmit)}
          className="w-full rounded-lg bg-primary hover:bg-primary/90"
          disabled={
            isLoading || selectedUser === t('EditTeamSidebar.selectUser')
          }
        >
          {isLoading ? 'Updating...' : t('EditTeamSidebar.updateTeam')}
        </Button>
      </div>
    </div>
  );
}
