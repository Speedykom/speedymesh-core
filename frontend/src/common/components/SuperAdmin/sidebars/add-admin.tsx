import type React from 'react';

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
import { X } from 'lucide-react';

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
    <div className="flex flex-col h-full z-[1000]">
      <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold text-accent">
            {t('addOrgSidebar.addAdminLabel')}
          </h2>
          <p className="text-sm text-accent opacity-70 mt-1">
            {t('addOrgSidebar.addAdminText')}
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
              htmlFor="org"
              className="block text-sm font-medium text-accent"
            >
              {t('organizationDetails.orgNameLabel')}
            </label>
            <TextInput
              placeholder={t('addOrgSidebar.orgNamePlaceholder') as string}
              id="org"
              className="rounded-lg border-gray-300 focus:border-tremor-brand-primary focus:ring-tremor-brand-primary"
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

          <div className="space-y-2">
            <label
              htmlFor="admin"
              className="block text-sm font-medium text-accent"
            >
              {t('addOrgSidebar.orgAdminLabel')}
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={toggleDropdown}
                className="flex justify-between items-center w-full px-4 py-3 bg-white border border-gray-300 rounded-lg shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-tremor-brand-primary focus:border-tremor-brand-primary transition-all hover:border-gray-400"
              >
                <span className="text-gray-900">
                  {selectedUser === t('addOrgSidebar.selectUser')
                    ? t('editOrgSidebar.selectUser')
                    : selectedUser}
                </span>
                <svg
                  className={`ml-2 h-5 w-5 text-gray-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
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
                <div className="absolute z-20 mt-1 w-full bg-white rounded-lg shadow-lg border border-gray-200 max-h-64">
                  <div className="p-3 border-b border-gray-200">
                    <input
                      type="text"
                      placeholder={t('editOrgSidebar.searchUsers')}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-tremor-brand-primary focus:border-tremor-brand-primary"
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
                        {t('addOrgSidebar.noUsersFound')}
                      </li>
                    ) : (
                      <li className="px-4 py-3 text-gray-500">
                        {t('editOrgSidebar.selectUser')}
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            {selectedUser === t('editOrgSidebar.selectUser') && (
              <span className="text-red-500 text-sm">
                {t('addOrgSidebar.userRequired')}
              </span>
            )}
          </div>
        </form>
      </div>

      <div className="p-6 border-t border-gray-200 bg-gray-50">
        <Button
          onClick={handleSubmit(onSubmit)}
          className="w-full rounded-lg"
          disabled={
            isLoadingOrg || selectedUser === t('addOrgSidebar.selectUser')
          }
        >
          {isLoadingOrg ? 'Creating...' : t('addOrgSidebar.createBtn')}
        </Button>
      </div>
    </div>
  );
}
