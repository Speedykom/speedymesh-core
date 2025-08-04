import {
  useAddUsersToTeamMutation,
  useCreateMemberMutation,
  useGetUsersWithNoTeamsMutation,
} from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import { useState, useEffect } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { X, UserPlus, Users } from 'lucide-react';

interface AddTeamMemberProps {
  id: string;
  closeSidebar: () => void;
  sidebar: boolean;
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
  sidebar,
}: AddTeamMemberProps) {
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
    reset,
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

  useEffect(() => {
    if (!sidebar) {
      setViewMode('create');
      setSelectedUsers([]);
      setSearchQuery('');
      reset();
    }
  }, [sidebar]);

  return (
    <div className="flex flex-col h-full z-[1000]">
      <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold text-primary">
            {t('addMemberSidebar.addTeamMember')}qzdqzdqzd
          </h2>
          <div className="flex items-center gap-2 mt-2">
            <button
              className={`px-3 py-1 text-sm rounded-lg transition-colors ${
                viewMode === 'create'
                  ? 'bg-primary text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
              onClick={() => setViewMode('create')}
            >
              <UserPlus size={14} className="inline mr-1" />
              {t('addMemberSidebar.createNew') || 'Create New'}
            </button>
            <button
              className={`px-3 py-1 text-sm rounded-lg transition-colors ${
                viewMode === 'existing'
                  ? 'bg-primary text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
              onClick={() => setViewMode('existing')}
            >
              <Users size={14} className="inline mr-1" />
              {t('addMemberSidebar.addExisting') || 'Add Existing'}
            </button>
          </div>
        </div>
        <button
          onClick={closeSidebar}
          className="p-2 hover:bg-gray-200 rounded-lg transition-colors"
        >
          <X size={20} className="text-gray-500" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 overscroll-contain">
        {viewMode === 'create' ? (
          <>
            <p className="text-gray-600 mb-6">
              {t('addMemberSidebar.addTeamMemberContent')}
            </p>
            <form
              onSubmit={handleSubmit(onSubmit)}
              className="flex flex-col gap-y-4"
            >
              <div className="space-y-2">
                <label
                  htmlFor="firstName"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('addMemberSidebar.firstNLabel')}
                </label>
                <TextInput
                  id="firstName"
                  className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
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
                  <p className="text-red-500 text-sm">
                    {String(errors.firstName.message)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="lastName"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('addMemberSidebar.lastNLabel')}
                </label>
                <TextInput
                  id="lastName"
                  className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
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
                  <p className="text-red-500 text-sm">
                    {String(errors.lastName.message)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="username"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('addMemberSidebar.userLabel')}
                </label>
                <TextInput
                  id="username"
                  className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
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
                  <p className="text-red-500 text-sm">
                    {String(errors.username.message)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="email"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('addMemberSidebar.emailLabel')}
                </label>
                <TextInput
                  id="email"
                  className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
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
                  <p className="text-red-500 text-sm">
                    {String(errors.email.message)}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="password"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('addMemberSidebar.passwordLabel')}
                </label>
                <TextInput
                  id="password"
                  type="password"
                  className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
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
                  <p className="text-red-500 text-sm">
                    {String(errors.password.message)}
                  </p>
                )}
              </div>

              <div className="border-t pt-4">
                <Controller
                  name="realm_role"
                  control={control}
                  render={({ field }) => (
                    <div className="flex gap-2 items-center">
                      <label className="text-sm font-medium text-gray-700">
                        {t('addMemberSidebar.roleL')}:
                      </label>
                      <span className="px-2 py-1 bg-primary/10 text-primary rounded-lg text-sm font-medium">
                        {t('addMemberSidebar.standardUser')}
                      </span>
                      <input type="hidden" {...field} value="standard_user" />
                    </div>
                  )}
                />
              </div>
            </form>
          </>
        ) : (
          <>
            <p className="text-gray-600 mb-4">
              {t('addMemberSidebar.selectExistingUsers') ||
                'Select users to add to the team'}
            </p>
            <div className="mb-4">
              <TextInput
                placeholder={
                  t('addMemberSidebar.searchUsers') || 'Search users...'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
              />
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {isLoading ? (
                <div className="text-center py-8 text-gray-500">Loading...</div>
              ) : users.length > 0 ? (
                users.map((user) => (
                  <div
                    key={user.id}
                    className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors"
                    onClick={() => toggleUserSelection(user.id)}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selectedUsers.includes(user.id)}
                        onChange={() => {}}
                        className="h-4 w-4 text-primary focus:ring-primary border-gray-300 rounded"
                      />
                      <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center text-white font-semibold text-sm">
                        {getUserDisplayName(user).charAt(0)}
                      </div>
                      <div>
                        <div className="font-medium text-gray-900">
                          {getUserDisplayName(user)}
                        </div>
                        <div className="text-sm text-gray-500">
                          {user.email}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-8 text-gray-500">
                  {t('addMemberSidebar.noUsersFound') || 'No users found'}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <div className="p-6 border-t border-gray-200 bg-gray-50">
        {viewMode === 'create' ? (
          <Button
            onClick={handleSubmit(onSubmit)}
            className="w-full rounded-lg bg-primary hover:bg-primary/90"
          >
            {t('addMemberSidebar.createBtn')}
          </Button>
        ) : (
          <Button
            onClick={addExistingUsers}
            className="w-full rounded-lg bg-primary hover:bg-primary/90"
            disabled={selectedUsers.length === 0}
          >
            {selectedUsers.length > 0
              ? `${t('addMemberSidebar.addUsers') || 'Add Users'} (${selectedUsers.length})`
              : t('addMemberSidebar.selectUsers') || 'Select Users'}
          </Button>
        )}
      </div>
    </div>
  );
}
