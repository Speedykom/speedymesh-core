import { Button, TextInput } from '@tremor/react';
import 'react-international-phone/style.css';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import {
  useCreateOrganizationMutation,
  useListUsersWithRolesQuery,
} from '@/modules/admin/admin';
import { toast } from 'react-toastify';

export default function AddAdminSidebar({
  setSidebar,
  sidebar,
  orgAdminIds,
}: {
  setSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  sidebar: boolean;
  orgAdminIds: string[];
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm();
  const [createOrganization, { isLoading: isLoadingOrg }] =
    useCreateOrganizationMutation();
  const { t } = useTranslation();

  const { data: usersResponse, isLoading: isUsersLoading } =
    useListUsersWithRolesQuery();

  const users = usersResponse?.users || [];

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState(
    t('addOrgSidebar.selectUser')
  );
  const [userId, setUserId] = useState('');

  const toggleDropdown = () => setIsOpen(!isOpen);

  const handleUserSelect = (user: { id?: string; username?: string }) => {
    if (!user.id || !user.username) return;
    setSelectedUser(user.username ?? t('addOrgSidebar.selectUser'));
    setUserId(user.id ?? '');
    setIsOpen(false);
    setSearchQuery('');
  };

  const filteredUsers =
    Array.isArray(users) && !isUsersLoading
      ? users.filter(
          (user: any) =>
            user.username?.toLowerCase().includes(searchQuery.toLowerCase()) &&
            !orgAdminIds?.includes(user.id)
        )
      : [];

  const onSubmit = async (data: any) => {
    try {
      if (!userId) {
        alert(t('addOrgSidebar.userRequired'));
        return;
      }
      const orgData = {
        name: data.org,
        admin_id: userId,
      };
      const response = await createOrganization({
        body: orgData,
      }).unwrap();

      if (
        response.validation === 'user already own an organization' ||
        response.validation === 'user already owns an organization'
      ) {
        reset();
        toast.error(t('organizationDetails.userAlreadyOwnsAnOrganization'));
      } else if (
        response.error &&
        response.error.includes('organization') &&
        response.error.includes('already exists')
      ) {
        reset();
        toast.error(t('organizationDetails.organizationNameAlreadyExists'));
      } else {
        reset();
        setSelectedUser(t('addOrgSidebar.selectUser'));
        setUserId('');
        setSidebar(false);
        setIsOpen(false);
      }
    } catch (err) {}
  };
  useEffect(() => {
    if (!sidebar) {
      reset();
      setSelectedUser(t('addOrgSidebar.selectUser'));
      setUserId('');
    }
  }, [sidebar, reset, t]);
  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">{t('addOrgSidebar.addAdminLabel')}</div>
      <p className="text-accent opacity-70">
        {t('addOrgSidebar.addAdminText')}
      </p>
      <form className="flex flex-col gap-y-3" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <label htmlFor="">{t('organizationDetails.orgNameLabel')}</label>
          <TextInput
            placeholder={t('addOrgSidebar.orgNamePlaceholder') as string}
            id="org"
            {...register('org', {
              required: t('addOrgSidebar.orgName') as string,
              minLength: {
                value: 3,
                message: t('addOrgSidebar.orgNameMinLength') as string,
              },
            })}
          />
          {errors.org && (
            <span className="text-red-500 text-sm">
              {errors.org?.message as string}
            </span>
          )}
        </div>
        <div className="relative w-full max-w-md mx-auto">
          <label htmlFor="" className="mt-2">
            {t('addOrgSidebar.orgAdminLabel')}
          </label>
          <button
            onClick={(e) => {
              e.preventDefault();
              toggleDropdown();
            }}
            className="flex justify-between items-center w-full px-4 py-2 bg-white border border-gray-300 rounded-md shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-tremor-brand-primary"
          >
            <span>
              {selectedUser === t('addOrgSidebar.selectUser')
                ? t('editOrgSidebar.selectUser')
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
                placeholder={t('editOrgSidebar.searchUsers')}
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
                    {t('addOrgSidebar.noUsersFound')}
                  </li>
                ) : (
                  <li className="px-4 py-2 text-gray-500">
                    {t('editOrgSidebar.selectUser')}
                  </li>
                )}
              </ul>
            </div>
          )}
          {selectedUser === t('editOrgSidebar.selectUser') && (
            <span className="text-red-500 text-sm mt-1">
              {t('addOrgSidebar.userRequired')}
            </span>
          )}
        </div>
        <Button
          className="mb-2"
          type="submit"
          disabled={
            isLoadingOrg || selectedUser === t('editOrgSidebar.selectUser')
          }
        >
          {t('addOrgSidebar.createBtn')}
        </Button>
      </form>
    </div>
  );
}
