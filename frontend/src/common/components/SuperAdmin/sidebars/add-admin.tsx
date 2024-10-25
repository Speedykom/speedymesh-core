/* eslint-disable @typescript-eslint/no-unused-vars */
import { Button, TextInput } from '@tremor/react';
import 'react-international-phone/style.css';
import { CountrySelector, PhoneInput } from 'react-international-phone';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function AddAdminSidebar() {
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('TN');

  const handleCountryChange = () => {
    // test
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
      <div className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="">{t('adminModalsSidebars.firstNLabel')}</label>
          <TextInput placeholder="John" />
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.lastNLabel')}</label>
          <TextInput placeholder="Doe" />
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.userLabel')}</label>
          <TextInput placeholder="john_doe" />
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.emailLabel')}</label>
          <TextInput placeholder="hello@speedykom.de" />
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.numberLabel')}</label>
          <PhoneInput
            inputProps={{
              style: { width: '90%' },
            }}
            defaultCountry="tn"
            value={phone}
            onChange={(phone) => setPhone(phone)}
          />
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.countryLabel')}</label>
          <div>
            <CountrySelector
              className="my-1"
              selectedCountry="tn"
              onSelect={({ iso2 }) => setCountry(iso2)}
            />
          </div>
        </div>
        <Button className="mb-2">{t('adminModalsSidebars.createBtn')}</Button>
      </div>
    </div>
  );
}
