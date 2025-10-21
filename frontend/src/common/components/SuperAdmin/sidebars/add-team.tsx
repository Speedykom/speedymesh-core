import { Button, TextInput } from '@tremor/react';
import { type Dispatch, type SetStateAction, useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { X, ChevronDown } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  useCreateTeamMutation,
  useListUsersWithTeamRolesQuery,
} from '@/modules/admin/admin';

export default function AddTeam({
  setSidebar,
  sidebar,
  organization_name,
}: {
  setSidebar: Dispatch<SetStateAction<boolean>>;
  sidebar: boolean;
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

  useEffect(() => {
    if (!sidebar) {
      setSelectedUser('Select a User');
      setUserId('');
      reset();
    }
  }, [sidebar, reset]);

  const filteredUsers =
    Array.isArray(users) && !isUsersLoading
      ? users.filter((user: any) =>
          user.username?.toLowerCase().includes(searchQuery?.toLowerCase())
        )
      : [];

  async function onSubmit(data: any) {
    const teamData = {
      team_name: data.teamName,
      team_admin_id: userId,
      organization_name: organization_name,
    };

    try {
      if (!userId) {
        toast.error(t('addTeamSidebar.errors.nameRequired'));
        return;
      }

      await createTeam(teamData).unwrap();
      reset();
      setSelectedUser(t('addTeamSidebar.selectAUser'));
      toast.success(t('addTeamSidebar.teamCreatedSuccessfully'));
      setUserId('');
      setSidebar(false);
    } catch (err: any) {
      let errorMsg =
        err?.data?.error || err?.error || (typeof err === 'string' ? err : '');

      if (err?.data?.error?.includes('errorMessage')) {
        try {
          errorMsg = JSON.parse(
            err.data.error.replace(/^.*b'|'.$/g, '')
          ).errorMessage;
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error(error);
        }
      }

      if (
        errorMsg.includes('already exists') &&
        errorMsg.includes('Sibling group named')
      ) {
        reset();
        toast.error(t('addTeamSidebar.errors.teamNameAlreadyExists'));
      } else {
        toast.error(t('addTeamSidebar.errors.unexpectedError'));
      }
    }
  }

  return (
    <div className="flex flex-col h-full z-[1000]">
      <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold text-primary">
            {t('addTeamSidebar.addTeam')}
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            {t('addTeamSidebar.addTeamContent')}
          </p>
        </div>
        <button
          onClick={() => setSidebar(false)}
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
              {t('addTeamSidebar.teamNLabel')}
            </label>
            <TextInput
              placeholder="Team 1"
              id="teamName"
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
              {...register('teamName', {
                required: t(
                  'addTeamSidebar.managementValidationFields.teamName'
                ),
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

          <div className="space-y-2">
            <label
              htmlFor="userSelect"
              className="block text-sm font-medium text-gray-700"
            >
              {t('addTeamSidebar.teamAdminLabel')}
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={toggleDropdown}
                className="flex justify-between items-center w-full px-4 py-3 bg-white border border-gray-300 rounded-lg shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition-all hover:border-gray-400"
              >
                <span className="text-gray-900">
                  {selectedUser === t('addTeamSidebar.selectAUser')
                    ? t('addTeamSidebar.selectAUser')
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
                      placeholder={t('addTeamSidebar.searchForUsers')}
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
                        {t('addTeamSidebar.noUsersFound')}
                      </li>
                    ) : (
                      <li className="px-4 py-3 text-gray-500">
                        {t('addTeamSidebar.selectUser')}
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            {selectedUser === t('addTeamSidebar.selectAUser') && (
              <span className="text-red-500 text-sm">
                {t('addTeamSidebar.errors.nameRequired')}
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
            isLoading || selectedUser === t('addTeamSidebar.selectAUser')
          }
        >
          {isLoading ? 'Creating...' : t('addTeamSidebar.createBtn')}
        </Button>
      </div>
    </div>
  );
}
