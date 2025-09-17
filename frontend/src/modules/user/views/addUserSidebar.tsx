import {
  useCreateAccountMutation,
  useGetRealmRoleOfUserQuery,
  useGetTeamsOfOrganizationAdminQuery,
} from '@/modules/admin/admin';
import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import { useEffect } from 'react';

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
  sidebar,
}: {
  setSidebar: React.Dispatch<React.SetStateAction<boolean>>;
  sidebar: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { data: teams } = useGetTeamsOfOrganizationAdminQuery({});
  const [createAccount, { isLoading }] = useCreateAccountMutation();
  const { data: roleData } = useGetRealmRoleOfUserQuery();
  const userRealmRole = roleData?.user_data.role;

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

      toast.success(t('accounts.success'));
      reset();
      setSidebar(false);
    } catch {
      toast.error(t('accounts.error'));
    }
  };

  const validRoles = [
    'super_admin',
    'organization_admin',
    'team_admin',
    'standard_user',
  ];

  useEffect(() => {
    if (!sidebar) {
      reset();
    }
  }, [reset, sidebar]);

  return (
    <div className="h-screen overflow-y-auto bg-white px-4 py-6 shadow-inner">
      <div className="text-xl font-semibold mb-1">{t('accounts.title')}</div>
      <p className="text-sm text-gray-500 mb-4">{t('accounts.label')}</p>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {[
          {
            name: 'firstName',
            label: 'addMemberSidebar.firstNLabel',
            placeholder: 'addMemberSidebar.firstNPlaceholder',
            minLength: 2,
          },
          {
            name: 'lastName',
            label: 'addMemberSidebar.lastNLabel',
            placeholder: 'addMemberSidebar.lastNPlaceholder',
            minLength: 2,
          },
          {
            name: 'username',
            label: 'addMemberSidebar.userLabel',
            placeholder: 'addMemberSidebar.userPlaceholder',
            minLength: 3,
          },
        ].map((field) => (
          <div key={field.name}>
            <label
              htmlFor={field.name}
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              {t(field.label)}
            </label>
            <Controller
              name={field.name as keyof FormInputs}
              control={control}
              rules={{
                required: t('addMemberSidebar.validation.required'),
                minLength: {
                  value: field.minLength!,
                  message: t('addMemberSidebar.validation.minLength', {
                    count: field.minLength!,
                  }),
                },
              }}
              render={({ field: controllerField }) => (
                <TextInput
                  id={field.name}
                  placeholder={t(field.placeholder)}
                  className="rounded-none"
                  error={!!errors[field.name as keyof FormInputs]}
                  errorMessage={errors[field.name as keyof FormInputs]?.message}
                  {...controllerField}
                />
              )}
            />
          </div>
        ))}

        <div>
          <label
            htmlFor="email"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            {t('addMemberSidebar.emailLabel')}
          </label>
          <Controller
            name="email"
            control={control}
            rules={{
              required: t('addMemberSidebar.validation.required'),
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: t('addUser.validEmail'),
              },
            }}
            render={({ field }) => (
              <TextInput
                id="email"
                placeholder={t('addMemberSidebar.emailPlaceholder')}
                className="rounded-none"
                error={!!errors.email}
                errorMessage={errors.email?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label
            htmlFor="password"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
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
                className="rounded-none"
                error={!!errors.password}
                errorMessage={errors.password?.message}
                {...field}
              />
            )}
          />
        </div>

        <div>
          <label
            htmlFor="realm_role"
            className="block text-sm font-medium text-gray-700 mb-1"
          >
            {t('addMemberSidebar.roleL')}
          </label>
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
                className="rounded-none"
              >
                {!(userRealmRole === 'organization_admin') && (
                  <SelectItem value="super_admin">
                    {t('addMemberSidebar.superAdmin')}
                  </SelectItem>
                )}
                {!(userRealmRole === 'organization_admin') && (
                  <SelectItem value="organization_admin">
                    {t('addMemberSidebar.organizationAdmin')}
                  </SelectItem>
                )}
                <SelectItem value="team_admin">
                  {t('addMemberSidebar.teamAdmin')}
                </SelectItem>
                <SelectItem value="standard_user">
                  {t('addMemberSidebar.standard_user')}
                </SelectItem>
              </Select>
            )}
          />
        </div>

        {userRealmRole === 'organization_admin' && (
          <div>
            <label
              htmlFor="team"
              className="block text-sm font-medium text-gray-700 mb-1"
            >
              {t('accessManagement.team')}
            </label>
            <Controller
              name="team"
              control={control}
              rules={{ required: t('addMemberSidebar.validation.required') }}
              render={({ field }) => (
                <Select
                  id="team"
                  value={field.value}
                  onValueChange={field.onChange}
                  className="rounded-none"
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
          className="mt-4 rounded-none"
          loading={isLoading}
          disabled={isLoading}
        >
          {t('accounts.btn')}
        </Button>
      </form>
    </div>
  );
}
