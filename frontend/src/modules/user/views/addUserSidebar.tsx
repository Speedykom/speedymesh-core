import {
  useCreateAccountMutation,
  useGetRealmRoleOfUserQuery,
  useGetTeamsOfOrganizationAdminQuery,
} from '@/modules/admin/admin';
import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';

interface FormInputs {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  realm_role: string;
  team: string;
}

export function CreateUserSidebar({
  setSidebar,
}: {
  setSidebar: React.Dispatch<React.SetStateAction<boolean>>;
}): JSX.Element {
  const { t } = useTranslation();
  const { data: teams } = useGetTeamsOfOrganizationAdminQuery({});
  const [createAccount, { isLoading }] = useCreateAccountMutation();
  const [submitError] = useState<string | null>(null);
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.realm_role;

  const {
    control,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<FormInputs>({
    defaultValues: {
      firstName: '',
      lastName: '',
      username: '',
      email: '',
      password: '',
      realm_role: 'standard_user',
      team: '',
    },
  });

  const onSubmit = async (data: FormInputs) => {
    try {
      await createAccount({
        body: {
          firstName: data.firstName,
          lastName: data.lastName,
          username: data.username,
          email: data.email,
          password: data.password,
          realm_role: data.realm_role,
          team: data.team,
        },
      }).unwrap();

      reset();
      setSidebar(false);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.log(err);
    }
  };

  const validRoles = [
    'super_admin',
    'organization_admin',
    'team_admin',
    'standard_user',
  ];

  return (
    <div className="mx-3 space-y-2 mt-3 pb-48">
      <div className="font-semibold">{t('accounts.title')}</div>
      <p className="text-accent opacity-70">{t('accounts.label')}</p>

      {submitError && (
        <div className="text-red-500 text-sm py-2">{submitError}</div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="firstName">{t('addMemberSidebar.firstNLabel')}</label>
          <Controller
            name="firstName"
            control={control}
            rules={{
              required: t('addMemberSidebar.validation.required'),
              minLength: {
                value: 2,
                message: t('addMemberSidebar.validation.minLength', {
                  count: 2,
                }),
              },
            }}
            render={({ field }) => (
              <TextInput
                id="firstName"
                placeholder={t('addMemberSidebar.firstNPlaceholder')}
                error={!!errors.firstName}
                errorMessage={errors.firstName?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label htmlFor="lastName">{t('addMemberSidebar.lastNLabel')}</label>
          <Controller
            name="lastName"
            control={control}
            rules={{
              required: t('addMemberSidebar.validation.required'),
              minLength: {
                value: 2,
                message: t('addMemberSidebar.validation.minLength', {
                  count: 2,
                }),
              },
            }}
            render={({ field }) => (
              <TextInput
                id="lastName"
                placeholder={t('addMemberSidebar.lastNPlaceholder')}
                error={!!errors.lastName}
                errorMessage={errors.lastName?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label htmlFor="username">{t('addMemberSidebar.userLabel')}</label>
          <Controller
            name="username"
            control={control}
            rules={{
              required: t('addMemberSidebar.validation.required'),
              minLength: {
                value: 3,
                message: t('addMemberSidebar.validation.minLength', {
                  count: 3,
                }),
              },
            }}
            render={({ field }) => (
              <TextInput
                id="username"
                placeholder={t('addMemberSidebar.userPlaceholder')}
                error={!!errors.username}
                errorMessage={errors.username?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label htmlFor="email">{t('addMemberSidebar.emailLabel')}</label>
          <Controller
            name="email"
            control={control}
            rules={{
              required: t('addMemberSidebar.validation.required'),
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: t('validEmail'),
              },
            }}
            render={({ field }) => (
              <TextInput
                id="email"
                placeholder={t('addMemberSidebar.emailPlaceholder')}
                error={!!errors.email}
                errorMessage={errors.email?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label htmlFor="password">
            {t('addMemberSidebar.passwordLabel')}
          </label>
          <Controller
            name="password"
            control={control}
            rules={{
              required: t('adminModalsSidebars.password'),
              minLength: {
                value: 8,
                message: t('adminModalsSidebars.password', {
                  count: 8,
                }),
              },
            }}
            render={({ field }) => (
              <TextInput
                id="password"
                type="password"
                placeholder={t('addMemberSidebar.passwordPlaceholder')}
                error={!!errors.password}
                errorMessage={errors.password?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label htmlFor="realm_role">{t('addMemberSidebar.roleL')}</label>
          <Controller
            name="realm_role"
            control={control}
            rules={{
              required: t('addMemberSidebar.validation.required'),
              validate: (value) =>
                validRoles.includes(value) ||
                t('addMemberSidebar.validation.invalidRole'),
            }}
            render={({ field }) => (
              <Select
                id="realm_role"
                value={field.value}
                onValueChange={field.onChange}
              >
                {!(userRealmRole === 'organization_admin') && (
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                )}
                {!(userRealmRole === 'organization_admin') && (
                  <SelectItem value="organization_admin">
                    Organization Admin
                  </SelectItem>
                )}
                <SelectItem value="team_admin">Team Admin</SelectItem>
                <SelectItem value="standard_user">Standard User</SelectItem>
              </Select>
            )}
          />
        </div>

        {userRealmRole === 'organization_admin' && (
          <div>
            <label htmlFor="team">{t('accessManagement.team')}</label>
            <Controller
              name="team"
              control={control}
              rules={{
                required: t('addMemberSidebar.validation.required'),
              }}
              render={({ field }) => (
                <Select
                  id="team"
                  value={field.value}
                  onValueChange={field.onChange}
                >
                  {teams?.teams.map((team: { id: string; name: string }) => (
                    <SelectItem key={team.id} value={String(team.id)}>
                      {team.name}
                    </SelectItem>
                  ))}
                </Select>
              )}
            />
          </div>
        )}

        <Button
          type="submit"
          className="mb-5"
          loading={isLoading}
          disabled={isLoading}
        >
          {t('accounts.btn')}
        </Button>
      </form>
    </div>
  );
}
