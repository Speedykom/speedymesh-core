import {
  useGetOrganizationQuery,
  useListUsersWithRolesQuery,
  useUpdateOrganizationMutation,
} from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

interface User {
  id?: string;
  username?: string;
}

export default function EditOrgSidebar({
  setEditSidebar,
  sidebar,
  selectedOrg,
}: {
  setEditSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  sidebar: boolean;
  selectedOrg: string | null;
}) {
  const sidebarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (sidebarRef.current) {
      sidebarRef.current.scrollTop = 0;
    }
  }, [setEditSidebar, selectedOrg]);

  const [updateOrganization, { isLoading: isUpdating }] =
    useUpdateOrganizationMutation();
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
      setSearchQuery(data?.organization_admin?.[0]?.username ?? '');
      setSelectedUserId(data?.organization_admin?.[0]?.id);
    }
  }, [data, sidebar]);

  const toggleDropdown = () => {
    setIsOpen(!isOpen);
    if (!isOpen) {
      setSearchQuery('');
    }
  };

  const handleUserSelect = (user: User) => {
    setSearchQuery(user.username ?? '');
    setSelectedUserId(user.id ?? null);
    setIsOpen(false);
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
      <div className="absolute z-20 mt-1 w-full bg-white rounded-lg shadow-lg border border-gray-200 max-h-64">
        <div className="p-3 border-b border-gray-200">
          <input
            type="text"
            placeholder={t('editOrgSidebar.searchUsers') as string}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-tremor-brand-primary focus:border-tremor-brand-primary"
          />
        </div>
        <ul className="max-h-48 overflow-y-auto">
          {filteredUsers.length > 0 ? (
            filteredUsers.map((user: User) => (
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
              {t('editOrgSidebar.noUsersFound')}
            </li>
          ) : (
            <li className="px-4 py-3 text-gray-500">
              {t('editOrgSidebar.selectUser')}
            </li>
          )}
        </ul>
      </div>
    );
  };

  return (
    <div ref={sidebarRef} className="flex flex-col h-full">
      <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold text-accent">
            {t('editOrgSidebar.editOrgLabel')}
          </h2>
          <p className="text-sm text-accent opacity-70 mt-1">
            {t('editOrgSidebar.editOrgText')}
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
        <form className="flex flex-col gap-y-6" onSubmit={onSubmit}>
          <div className="space-y-2">
            <label
              htmlFor="org"
              className="block text-sm font-medium text-accent"
            >
              {t('editOrgSidebar.orgName')}
            </label>
            <TextInput
              placeholder={t('editOrgSidebar.orgName') as string}
              id="org"
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              className="rounded-lg border-gray-300 focus:border-tremor-brand-primary focus:ring-tremor-brand-primary"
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

          <div className="space-y-2">
            <label
              htmlFor="admin"
              className="block text-sm font-medium text-accent"
            >
              {t('editOrgSidebar.orgAdmin')}
            </label>
            <div className="relative">
              <button
                type="button"
                className="flex justify-between items-center w-full px-4 py-3 bg-white border border-gray-300 rounded-lg shadow-sm text-left focus:outline-none focus:ring-2 focus:ring-tremor-brand-primary focus:border-tremor-brand-primary transition-all hover:border-gray-400"
                onClick={toggleDropdown}
              >
                <span className="text-gray-900">
                  {searchQuery || t('editOrgSidebar.selectUser')}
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
              {renderDropdown()}
            </div>
            {!selectedUserId && (
              <span className="text-red-500 text-sm">
                {t('editOrgSidebar.userRequired')}
              </span>
            )}
          </div>
        </form>
      </div>

      <div className="p-6 border-t border-gray-200 bg-gray-50">
        <Button
          onClick={onSubmit}
          className="w-full rounded-lg"
          disabled={
            isOrgLoading ||
            isUsersLoading ||
            isUpdating ||
            !organizationName.trim() ||
            !selectedUserId
          }
        >
          {isUpdating ? 'Updating...' : t('editOrgSidebar.updateBtn')}
        </Button>
      </div>
    </div>
  );
}
