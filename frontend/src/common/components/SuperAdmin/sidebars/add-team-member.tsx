import { useCreateMemberMutation } from '@/modules/admin/admin';
import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import React from 'react';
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

export default function AddTeamMember({
  id,
  closeSidebar,
}: AddTeamMemberProps) {
  const { t } = useTranslation();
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
      },
    });
    closeSidebar();
  };

  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">
        {t('adminModalsSidebars.addTeamMember')}
      </div>
      <p className="text-accent opacity-70">
        {t('adminModalsSidebars.addTeamMemberContent')}
      </p>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="firstName">
            {t('adminModalsSidebars.firstNLabel')}
          </label>
          <TextInput
            id="firstName"
            {...register('firstName', {
              required: t('validation.required'),
              minLength: {
                value: 2,
                message: t('validation.minLength', { count: 2 }),
              },
            })}
            placeholder="Jane"
          />
          {errors.firstName?.message && (
            <p className="text-red-500 text-xs">
              {String(errors.firstName.message)}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="lastName">
            {t('adminModalsSidebars.lastNLabel')}
          </label>
          <TextInput
            id="lastName"
            {...register('lastName', {
              required: t('validation.required'),
              minLength: {
                value: 2,
                message: t('validation.minLength', { count: 2 }),
              },
            })}
            placeholder="Doe"
          />
          {errors.lastName?.message && (
            <p className="text-red-500 text-xs">
              {String(errors.lastName.message)}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="username">{t('adminModalsSidebars.userLabel')}</label>
          <TextInput
            id="username"
            {...register('username', {
              required: t('validation.required'),
              minLength: {
                value: 3,
                message: t('validation.minLength', { count: 3 }),
              },
            })}
            placeholder="jane.doe"
          />
          {errors.username?.message && (
            <p className="text-red-500 text-xs">
              {String(errors.username.message)}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="email">{t('adminModalsSidebars.emailLabel')}</label>
          <TextInput
            id="email"
            {...register('email', {
              required: t('validation.required'),
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: t('validation.invalidEmail'),
              },
            })}
            placeholder="hello@speedykom.de"
          />
          {errors.email?.message && (
            <p className="text-red-500 text-xs">
              {String(errors.email.message)}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="password">
            {t('adminModalsSidebars.passwordLabel')}
          </label>
          <TextInput
            id="password"
            type="password"
            {...register('password', {
              required: t('validation.required'),
              minLength: {
                value: 6,
                message: t('validation.minLength', { count: 6 }),
              },
            })}
            placeholder="Enter password"
          />
          {errors.password?.message && (
            <p className="text-red-500 text-xs">
              {String(errors.password.message)}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="realm_role">{t('adminModalsSidebars.roleL')}</label>
          <Controller
            name="realm_role"
            control={control}
            rules={{ required: t('validation.required') }}
            render={({ field }) => (
              <Select
                id="realm_role"
                value={field.value}
                onValueChange={field.onChange}
              >
                <SelectItem value="super_admin">Super Admin</SelectItem>
                <SelectItem value="organization_admin">
                  Organization Admin
                </SelectItem>
                <SelectItem value="team_admin">Team Admin</SelectItem>
                <SelectItem value="standard_user">Standard User</SelectItem>
              </Select>
            )}
          />
          {errors.realm_role?.message && (
            <p className="text-red-500 text-xs">
              {String(errors.realm_role.message)}
            </p>
          )}
        </div>
        <Button type="submit" className="mb-5">
          {t('adminModalsSidebars.createBtn')}
        </Button>
      </form>
    </div>
  );
}
