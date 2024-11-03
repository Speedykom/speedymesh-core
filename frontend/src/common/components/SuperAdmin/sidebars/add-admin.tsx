import { Button, TextInput } from '@tremor/react';
import 'react-international-phone/style.css';
import { CountrySelector, PhoneInput } from 'react-international-phone';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import {
  useCreateOrganizationMutation,
  useCreateUserMutation,
} from '@/modules/admin/admin';

export default function AddAdminSidebar({
  setSidebar,
}: {
  setSidebar: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('TN');
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm();

  const [createUser] = useCreateUserMutation();
  const [createOrganization, { isLoading: isLoadingOrg }] =
    useCreateOrganizationMutation();

  const handleCountryChange = (iso2: string) => {
    setCountry(iso2);
  };

  const onSubmit = async (data: any) => {
    try {
      const userData = {
        firstName: data.name,
        lastName: data.lastName,
        username: data.username,
        email: data.email,
        phone: phone,
        country: country,
        enabled: true,
        emailVerified: false,
      };

      const payload = await createUser({
        body: userData,
      }).unwrap();

      const orgData = {
        name: data.org,
        admin_id: payload.user.id,
      };

      await createOrganization({
        body: orgData,
      }).unwrap();

      reset();
      setPhone('');
      setCountry('TN');
      setSidebar(false);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('failed to create user:', err);
    }
  };
  const { t } = useTranslation();

  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">
        {t('adminModalsSidebars.addAdminLabel')}
      </div>
      <p className="text-accent opacity-70">
        {t('adminModalsSidebars.addAdminText')}
      </p>
      <div className="flex justify-center">
        <div className="border-[2px] border-primary rounded-full w-28 h-28 bg-gray-400 flex items-center text-center text-xs">
          <div className="mx-2 text-blue-700 font-semibold">
            {t('adminModalsSidebars.dropImgText')}
          </div>
        </div>
      </div>
      <form className="flex flex-col gap-y-3" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <label htmlFor="">Organization Name</label>
          <TextInput
            placeholder="Org 1"
            id="org"
            {...register('org', {
              required: t('managementValidationFields.orgName'),
            })}
          />
          {errors.org && (
            <span className="text-red-500 text-sm">
              {errors.org.message as string}
            </span>
          )}
        </div>
        <div>
          <label htmlFor="name">{t('adminModalsSidebars.firstNLabel')}</label>
          <TextInput
            id="name"
            placeholder="John"
            {...register('name', {
              required: t('managementValidationFields.name'),
            })}
          />
          {errors.name && (
            <span className="text-red-500 text-sm">
              {errors.name.message as string}
            </span>
          )}
        </div>

        <div>
          <label htmlFor="lastName">
            {t('adminModalsSidebars.lastNLabel')}
          </label>
          <TextInput
            id="lastName"
            placeholder="Doe"
            {...register('lastName', {
              required: t('managementValidationFields.lastName'),
            })}
          />
          {errors.lastName && (
            <span className="text-red-500 text-sm">
              {errors.lastName.message as string}
            </span>
          )}
        </div>

        <div>
          <label htmlFor="username">{t('adminModalsSidebars.userLabel')}</label>
          <TextInput
            id="username"
            placeholder="john_doe"
            {...register('username', {
              required: t('managementValidationFields.username'),
            })}
          />
          {errors.username && (
            <span className="text-red-500 text-sm">
              {errors.username.message as string}
            </span>
          )}
        </div>

        <div>
          <label htmlFor="email">{t('adminModalsSidebars.emailLabel')}</label>
          <TextInput
            id="email"
            placeholder="hello@speedykom.de"
            {...register('email', {
              required: t('managementValidationFields.requiredEmail'),
              pattern: {
                value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
                message: t('managementValidationFields.invalidPattern'),
              },
            })}
          />
          {errors.email && (
            <span className="text-red-500 text-sm">
              {errors.email.message as string}
            </span>
          )}
        </div>

        <div>
          <label htmlFor="phone">{t('adminModalsSidebars.numberLabel')}</label>
          <PhoneInput
            inputProps={{
              style: { width: '90%' },
              id: 'phone',
            }}
            defaultCountry="tn"
            value={phone}
            onChange={(phone) => setPhone(phone)}
          />
        </div>

        <div>
          <label htmlFor="country">
            {t('adminModalsSidebars.countryLabel')}
          </label>
          <div>
            <CountrySelector
              className="my-1"
              selectedCountry="tn"
              onSelect={({ iso2 }) => handleCountryChange(iso2)}
            />
          </div>
        </div>

        <Button className="mb-2" type="submit" disabled={isLoadingOrg}>
          {t('adminModalsSidebars.createBtn')}
        </Button>
      </form>
    </div>
  );
}
