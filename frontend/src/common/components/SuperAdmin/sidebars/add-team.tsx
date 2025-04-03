import { Button, TextInput } from '@tremor/react';
import React, { Dispatch, SetStateAction, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  useCreateTeamMutation,
  useListUsersWithTeamRolesQuery,
} from '@/modules/admin/admin';

export default function AddTeam({
  setSidebar,
  organization_name,
}: {
  setSidebar: Dispatch<SetStateAction<boolean>>;
  organization_name: string;
}) {
  const { t } = useTranslation();
  const [createTeam, { isLoading }] = useCreateTeamMutation();
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm();

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState('Select a User');
  const [userId, setUserId] = useState('');

  const { data: usersResponse, isLoading: isUsersLoading } =
    useListUsersWithTeamRolesQuery();
  const users = usersResponse?.users || [];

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
          user.username?.toLowerCase().includes(searchQuery?.toLowerCase())
        )
      : [];

  async function onSubmit(data: any) {
    try {
      if (!userId) {
        alert(t('addTeamSidebar.errors.nameRequired'));
        return;
      }

      await createTeam({
        team_name: data.teamName,
        team_admin_id: userId,
        organization_name: organization_name,
      }).unwrap();

      reset();
      setSelectedUser(t('addTeamSidebar.selectAUser')); // Adjusted for translation hook
      setUserId('');
      setSidebar(false);
    } catch (err) {}
  }

  return (
    <div className="mx-3 space-y-2 mt-3 h-screen">
      <div className="font-semibold">{t('addTeamSidebar.addTeam')}</div>
      <p className="text-accent opacity-70">
        {t('addTeamSidebar.addTeamContent')}
      </p>
      <form className="flex flex-col gap-y-3" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <label htmlFor="teamName">{t('addTeamSidebar.teamNLabel')}</label>
          <TextInput
            placeholder="Team 1"
            id="teamName"
            {...register('teamName', {
              required: t('addTeamSidebar.managementValidationFields.teamName'),
              minLength: {
                value: 3,
                message: t('addTeamSidebar.teamNameMinLength'),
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
            {t('addTeamSidebar.teamAdminLabel')}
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
              {selectedUser === t('addTeamSidebar.selectAUser')
                ? t('addTeamSidebar.selectAUser')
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
                placeholder={t('addTeamSidebar.searchForUsers')}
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
                    {t('addTeamSidebar.noUsersFound')}
                  </li>
                ) : (
                  <li className="px-4 py-2 text-gray-500">
                    {t('addTeamSidebar.selectUser')}
                  </li>
                )}
              </ul>
            </div>
          )}

          {selectedUser === t('addTeamSidebar.selectAUser') && (
            <span className="text-red-500 text-sm mt-1">
              {t('addTeamSidebar.errors.nameRequired')}
            </span>
          )}
        </div>

        <Button
          className="mb-5"
          disabled={
            isLoading || selectedUser === t('addTeamSidebar.selectAUser')
          }
          type="submit"
        >
          {t('addTeamSidebar.createBtn')}
        </Button>
      </form>
    </div>
  );
}
