import {
  useAddUsersToTeamMutation,
  useCreateMemberMutation,
  useGetUsersWithNoTeamsMutation,
} from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import React, { useState, useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

interface AddTeamMemberProps {
  id: string;
  closeSidebar: () => void;
}

interface FormInputs {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  realm_role: string;
}

interface UserWithNoTeam {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
}

export default function AddTeamMember({
  id,
  closeSidebar,
}: AddTeamMemberProps) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [addUserToTeam] = useAddUsersToTeamMutation();
  const [getUsersWithNoTeams] = useGetUsersWithNoTeamsMutation();
  const { t } = useTranslation();
  const [viewMode, setViewMode] = useState<'create' | 'existing'>('create');
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<UserWithNoTeam[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInputs>({
    defaultValues: {
      realm_role: 'standard_user',
    },
  });
  const [createMember] = useCreateMemberMutation();

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        setIsLoading(true);
        const response = await getUsersWithNoTeams({
          search: searchQuery,
        }).unwrap();
        setUsers(response.users || []);
      } finally {
        setIsLoading(false);
      }
    };

    const debounceTimer = setTimeout(() => {
      fetchUsers();
    }, 300);

    return () => clearTimeout(debounceTimer);
  }, [searchQuery, getUsersWithNoTeams]);

  const onSubmit = (data: FormInputs) => {
    createMember({
      id: id,
      body: {
        firstName: data.firstName,
        lastName: data.lastName,
        username: data.username,
        email: data.email,
        password: data.password,
        realm_role: data.realm_role,
        team: id,
      },
    });
    closeSidebar();
  };

  const toggleUserSelection = (userId: string) => {
    if (selectedUsers.includes(userId)) {
      setSelectedUsers(selectedUsers.filter((id) => id !== userId));
    } else {
      setSelectedUsers([...selectedUsers, userId]);
    }
  };

  function addExistingUsers() {
    addUserToTeam({
      user_ids: selectedUsers,
      team_id: id,
    })
      .unwrap()
      .then(() => {
        closeSidebar();
        window.location.reload();
      });
  }

  const getUserDisplayName = (user: UserWithNoTeam) => {
    if (user.firstName && user.lastName) {
      return `${user.firstName} ${user.lastName}`;
    }
    return user.username;
  };

  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="flex items-center justify-between">
        <div className="font-semibold">
          {t('addMemberSidebar.addTeamMember')}
        </div>
        <button
          className="text-blue-600 underline text-sm font-medium"
          onClick={() =>
            setViewMode(viewMode === 'create' ? 'existing' : 'create')
          }
        >
          {viewMode === 'create'
            ? t('addMemberSidebar.addExisting') || 'Add Existing'
            : t('addMemberSidebar.createNew') || 'Create New'}
        </button>
      </div>

      {viewMode === 'create' ? (
        <>
          <p className="text-accent opacity-70">
            {t('addMemberSidebar.addTeamMemberContent')}
          </p>
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="flex flex-col gap-y-3"
          >
            <div>
              <label htmlFor="firstName">
                {t('addMemberSidebar.firstNLabel')}
              </label>
              <TextInput
                id="firstName"
                {...register('firstName', {
                  required: t('addMemberSidebar.validation.required'),
                  minLength: {
                    value: 2,
                    message: t('addMemberSidebar.validation.minLength', {
                      count: 2,
                    }),
                  },
                })}
                placeholder={t('addMemberSidebar.firstNPlaceholder')}
              />
              {errors.firstName?.message && (
                <p className="text-red-500 text-xs">
                  {String(errors.firstName.message)}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="lastName">
                {t('addMemberSidebar.lastNLabel')}
              </label>
              <TextInput
                id="lastName"
                {...register('lastName', {
                  required: t('addMemberSidebar.validation.required'),
                  minLength: {
                    value: 2,
                    message: t('addMemberSidebar.validation.minLength', {
                      count: 2,
                    }),
                  },
                })}
                placeholder={t('addMemberSidebar.lastNPlaceholder')}
              />
              {errors.lastName?.message && (
                <p className="text-red-500 text-xs">
                  {String(errors.lastName.message)}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="username">
                {t('addMemberSidebar.userLabel')}
              </label>
              <TextInput
                id="username"
                {...register('username', {
                  required: t('addMemberSidebar.validation.required'),
                  minLength: {
                    value: 3,
                    message: t('addMemberSidebar.validation.minLength', {
                      count: 3,
                    }),
                  },
                })}
                placeholder={t('addMemberSidebar.userPlaceholder')}
              />
              {errors.username?.message && (
                <p className="text-red-500 text-xs">
                  {String(errors.username.message)}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="email">{t('addMemberSidebar.emailLabel')}</label>
              <TextInput
                id="email"
                {...register('email', {
                  required: t('addMemberSidebar.validation.required'),
                  pattern: {
                    value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                    message: t('addMemberSidebar.validation.invalidEmail'),
                  },
                })}
                placeholder={t('addMemberSidebar.emailPlaceholder')}
              />
              {errors.email?.message && (
                <p className="text-red-500 text-xs">
                  {String(errors.email.message)}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="password">
                {t('addMemberSidebar.passwordLabel')}
              </label>
              <TextInput
                id="password"
                type="password"
                {...register('password', {
                  required: t('addMemberSidebar.validation.required'),
                  minLength: {
                    value: 6,
                    message: t('addMemberSidebar.validation.minLength', {
                      count: 6,
                    }),
                  },
                })}
                placeholder={t('addMemberSidebar.passwordPlaceholder')}
              />
              {errors.password?.message && (
                <p className="text-red-500 text-xs">
                  {String(errors.password.message)}
                </p>
              )}
            </div>
            <div className="border-t pt-3">
              <Controller
                name="realm_role"
                control={control}
                render={({ field }) => (
                  <div className="flex gap-2 items-center">
                    <label className="text-sm font-medium">
                      {t('addMemberSidebar.roleL')}:
                    </label>
                    <span className="italic text-blue-600">
                      {t('addMemberSidebar.standardUser')}
                    </span>
                    <input type="hidden" {...field} value="standard_user" />
                  </div>
                )}
              />
            </div>
            <Button type="submit" className="mb-5">
              {t('addMemberSidebar.createBtn')}
            </Button>
          </form>
        </>
      ) : (
        <>
          <p className="text-accent opacity-70 mb-4">
            {t('addMemberSidebar.selectExistingUsers') ||
              'Select users to add to the team'}
          </p>

          <div className="mb-3">
            <TextInput
              placeholder={
                t('addMemberSidebar.searchUsers') || 'Search users...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="space-y-1 max-h-60 overflow-y-auto">
            {isLoading ? (
              <div className="text-center py-4 text-gray-500 text-sm">
                {'...'}
              </div>
            ) : users.length > 0 ? (
              users.map((user) => (
                <div
                  key={user.id}
                  className="py-2 flex items-center justify-between cursor-pointer"
                  onClick={() => toggleUserSelection(user.id)}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedUsers.includes(user.id)}
                      onChange={() => {}}
                      className="h-4 w-4 text-blue-600"
                    />
                    <div>
                      <div className="font-medium text-sm">
                        {getUserDisplayName(user)}
                      </div>
                      <div className="text-xs text-gray-500">{user.email}</div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-4 text-gray-500 text-sm">
                {t('addMemberSidebar.noUsersFound') || 'No users found'}
              </div>
            )}
          </div>

          <div className="mt-6 mb-5">
            <Button
              onClick={addExistingUsers}
              className="w-full"
              disabled={selectedUsers.length === 0}
            >
              {selectedUsers.length > 0
                ? t('addMemberSidebar.addUsers') ||
                  `Add Users (${selectedUsers.length})`
                : t('addMemberSidebar.selectUsers') || 'Select Users'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
