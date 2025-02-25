import {
  useGetOrganizationQuery,
  useListUsersWithRolesQuery,
  useUpdateOrganizationMutation,
} from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface User {
  id?: string;
  username?: string;
}

export default function EditOrgSidebar({
  setEditSidebar,
  selectedOrg,
}: {
  setEditSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  selectedOrg: string | null;
}) {
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (sidebarRef.current) {
      sidebarRef.current.scrollTop = 0;
    }
  }, [setEditSidebar, selectedOrg]);
  const [updateOrganization] = useUpdateOrganizationMutation();
  const { data, isLoading: isOrgLoading } = useGetOrganizationQuery({
    id: selectedOrg ?? '',
  });
  const { t } = useTranslation();
  const { data: usersResponse, isLoading: isUsersLoading } =
    useListUsersWithRolesQuery();
  const users = useMemo(() => usersResponse?.users || [], [usersResponse]);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(
    data?.organization_admin?.[0]?.username ?? ''
  );
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [organizationName, setOrganizationName] = useState<string>(
    data?.organization_name ?? ''
  );

  const filteredUsers = useMemo(() => {
    if (!Array.isArray(users) || isUsersLoading) return [];
    return users.filter((user: User) =>
      user.username?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [users, isUsersLoading, searchQuery]);

  useEffect(() => {
    if (data?.organization_name) {
      setOrganizationName(data.organization_name);
    }
    if (data?.organization_admin) {
      setSearchQuery(data?.organization_admin?.[0]?.username);
    }
  }, [data]);

  const toggleDropdown = () => {
    setIsOpen(!isOpen);
    setSearchQuery('');
  };

  const handleUserSelect = (user: User) => {
    setSearchQuery(user.username ?? '');
    setSelectedUserId(user.id ?? null);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!organizationName.trim()) {
      alert(t('editOrgSidebar.orgNameRequired'));
      return;
    }

    if (organizationName.length < 3) {
      alert(t('editOrgSidebar.orgNameMinLength', { minLength: 3 }));
      return;
    }

    if (!selectedUserId) {
      alert(t('editOrgSidebar.userRequired'));
      return;
    }

    try {
      const orgData = {
        organization_name: organizationName,
        organization_admin: selectedUserId,
      };

      await updateOrganization({
        id: selectedOrg ?? '',
        body: orgData,
      }).unwrap();

      setEditSidebar(false);
    } catch (err) {}
  };

  const renderDropdown = () => {
    if (!isOpen) return null;
    return (
      <div className="absolute z-10 mt-1 w-full bg-white rounded-md shadow-lg">
        <input
          type="text"
          placeholder={t('editOrgSidebar.searchUsers') as string}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="rounded-md w-full px-4 py-2 border-b border-gray-300 outline-none focus:ring-2 focus:ring-tremor-brand-primary"
        />
        <ul className="max-h-64 overflow-y-auto">
          {filteredUsers.length > 0 ? (
            filteredUsers.map((user: User) => (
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
              {t('editOrgSidebar.noUsersFound')}
            </li>
          ) : (
            <li className="px-4 py-2 text-gray-500">
              {t('editOrgSidebar.selectUser')}
            </li>
          )}
        </ul>
      </div>
    );
  };

  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">{t('editOrgSidebar.editOrgLabel')}</div>
      <p className="text-accent opacity-70">
        {t('editOrgSidebar.editOrgText')}
      </p>

      <form className="flex flex-col gap-y-3" onSubmit={onSubmit}>
        <div>
          <label htmlFor="org" className="block mb-1">
            {t('editOrgSidebar.orgName')}
          </label>
          <TextInput
            placeholder={t('editOrgSidebar.orgName') as string}
            id="org"
            value={organizationName}
            onChange={(e) => setOrganizationName(e.target.value)}
          />
          {!organizationName.trim() && (
            <span className="text-red-500 text-sm">
              {t('editOrgSidebar.orgNameRequired')}
            </span>
          )}
          {organizationName.length < 3 && organizationName.trim() && (
            <span className="text-red-500 text-sm">
              {t('editOrgSidebar.orgNameMinLength', { minLength: 3 })}
            </span>
          )}
        </div>

        <div className="relative w-full max-w-md mx-auto">
          <label htmlFor="admin" className="mt-2">
            {t('editOrgSidebar.orgAdmin')}
          </label>
          <button
            type="button"
            className="flex justify-between items-center w-full px-4 py-2 bg-white border border-gray-300 rounded-md shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-tremor-brand-primary"
            onClick={toggleDropdown}
          >
            <span>{searchQuery || t('editOrgSidebar.selectUser')}</span>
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
          {renderDropdown()}
          {!selectedUserId && (
            <span className="text-red-500 text-sm mt-1">
              {t('editOrgSidebar.userRequired')}
            </span>
          )}
        </div>

        <Button
          className="mb-2 mt-20"
          type="submit"
          disabled={
            isOrgLoading ||
            isUsersLoading ||
            !organizationName.trim() ||
            !selectedUserId
          }
        >
          {t('editOrgSidebar.updateBtn')}
        </Button>
      </form>
    </div>
  );
}
