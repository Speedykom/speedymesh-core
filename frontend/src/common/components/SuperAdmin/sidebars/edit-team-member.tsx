import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import React from 'react';
import { useTranslation } from 'react-i18next';

export default function EditTeamMember() {
  const { t } = useTranslation();
  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">
        {t('adminModalsSidebars.editTeamMember')}
      </div>
      <p className="text-accent opacity-70">
        {t('adminModalsSidebars.editTeamMemberContent')}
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
          <div>number etc.</div>
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.countryLabel')}</label>
          <div className="my-2">
            {/* <ReactCountryDropdown
              onSelect={handleCountryChange}
              defaultCountry="TN"
            /> */}
          </div>
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.roleL')}</label>
          <Select defaultValue="">
            <SelectItem value="1">Organization Admin</SelectItem>
            <SelectItem value="2">Team Admin</SelectItem>
            <SelectItem value="3">Super User</SelectItem>
          </Select>
        </div>
        <Button className="mb-5">{t('adminModalsSidebars.createBtn')}</Button>
      </div>
    </div>
  );
}
