import {
  useListUsersWithTeamRolesQuery,
  useUpdateTeamMutation,
  useListTeamQuery,
} from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

export default function EditTeamSidebar({
  setEditSidebar,
  selectedTeam,
}: {
  setEditSidebar: React.Dispatch<React.SetStateAction<boolean>>;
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
  }, [teamData, setValue, t]);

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
    <div className="mx-3 space-y-2 mt-3 h-screen">
      <div className="font-semibold">{t('EditTeamSidebar.editTeam')}</div>
      <p className="text-accent opacity-70">
        {t('EditTeamSidebar.editTeamContent')}
      </p>
      <form className="flex flex-col gap-y-3" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <label htmlFor="teamName">{t('EditTeamSidebar.teamNLabel')}</label>
          <TextInput
            placeholder={t('EditTeamSidebar.teamPlaceholder') as string}
            id="teamName"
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

        <div className="relative w-full max-w-md mx-auto">
          <label htmlFor="userSelect" className="mt-2">
            {t('EditTeamSidebar.teamAdminLabel')}
          </label>
          <button
            id="userSelect"
            onClick={(e) => {
              e.preventDefault();
              toggleDropdown();
            }}
            className="flex justify-between items-center w-full px-4 py-2 bg-white border border-gray-300 rounded-md shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-tremor-brand-primary"
          >
            <span>
              {selectedUser === t('EditTeamSidebar.selectUser')
                ? t('EditTeamSidebar.selectUser')
                : selectedUser}
            </span>
            <svg
              className="ml-2 h-5 w-5 text-gray-500"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
          {isOpen && (
            <div className="absolute z-10 mt-1 w-full bg-white rounded-md shadow-lg">
              <input
                type="text"
                placeholder={t('EditTeamSidebar.searchForUsers') as string}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-md w-full px-4 py-2 border-b border-gray-300 outline-none focus:ring-2 focus:ring-tremor-brand-primary"
              />
              <ul className="max-h-64 overflow-y-auto">
                {filteredUsers.length > 0 ? (
                  filteredUsers.map((user: any) => (
                    <li
                      key={user.id}
                      onClick={() => handleUserSelect(user)}
                      className="px-4 py-2 hover:bg-gray-100 cursor-pointer"
                    >
                      {user.username}
                    </li>
                  ))
                ) : searchQuery ? (
                  <li className="px-4 py-2 text-gray-500">
                    {t('EditTeamSidebar.noUsersFound')}
                  </li>
                ) : (
                  <li className="px-4 py-2 text-gray-500">
                    {t('EditTeamSidebar.selectUser')}
                  </li>
                )}
              </ul>
            </div>
          )}
          {selectedUser === t('EditTeamSidebar.selectUser') && (
            <span className="text-red-500 text-sm mt-1">
              {t('EditTeamSidebar.userRequired')}
            </span>
          )}
        </div>

        <Button
          className="mb-5"
          disabled={
            isLoading || selectedUser === t('EditTeamSidebar.selectUser')
          }
          type="submit"
        >
          {t('EditTeamSidebar.updateTeam')}
        </Button>
      </form>
    </div>
  );
}
