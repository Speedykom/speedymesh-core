import type React from 'react';

import { TextInput } from '@tremor/react';
import 'react-international-phone/style.css';
import { useMemo, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import {
  useCreateOrganizationMutation,
  useListUsersWithRolesQuery,
} from '@/modules/admin/admin';
import { X } from 'lucide-react';
import Dropdown, {
  type DropdownOption,
} from '@/common/components/ui/Dropdown/Dropdown';
import Button from '@/common/components/ui/Button';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';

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

  const users = useMemo(
    () => (usersResponse?.users || []) as any[],
    [usersResponse]
  );

  const [userId, setUserId] = useState('');
  const [submitError, setSubmitError] = useState('');

  const userOptions = useMemo<DropdownOption[]>(
    () =>
      users
        .filter((user: any) => user.username && !orgAdminIds?.includes(user.id))
        .map((user: any) => ({ value: user.id, label: user.username })),
    [users, orgAdminIds]
  );

  const onSubmit = async (data: any) => {
    setSubmitError('');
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
        setSubmitError(t('organizationDetails.userAlreadyOwnsAnOrganization'));
      } else if (
        response.error &&
        response.error.includes('organization') &&
        response.error.includes('already exists')
      ) {
        reset();
        setSubmitError(t('organizationDetails.organizationNameAlreadyExists'));
      } else {
        reset();
        setUserId('');
        setSidebar(false);
      }
    } catch (err) {}
  };
  useEffect(() => {
    if (!sidebar) {
      reset();
      setUserId('');
      setSubmitError('');
    }
  }, [sidebar, reset]);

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
        <Button
          variant="ghost"
          icon={X}
          aria-label={t('buttons.close')}
          onClick={() => setSidebar(false)}
        />
      </div>

      <div className="flex-1 overflow-y-auto p-6 overscroll-contain">
        <form
          className="flex flex-col gap-y-6"
          onSubmit={handleSubmit(onSubmit)}
        >
          {submitError && (
            <InlineAlert
              variant="error"
              message={submitError}
              data-testid="add-admin-sidebar-error"
            />
          )}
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
            <Dropdown
              options={userOptions}
              value={userId || null}
              onChange={setUserId}
              placeholder={t('editOrgSidebar.selectUser')}
              searchable
              searchPlaceholder={t('editOrgSidebar.searchUsers')}
              loading={isUsersLoading}
              emptyMessage={t('addOrgSidebar.noUsersFound')}
            />
            {!userId && (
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
          disabled={isLoadingOrg || !userId}
        >
          {isLoadingOrg ? t('shared.creating') : t('addOrgSidebar.createBtn')}
        </Button>
      </div>
    </div>
  );
}
