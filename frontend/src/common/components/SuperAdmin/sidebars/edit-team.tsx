import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import React from 'react';
import { useTranslation } from 'react-i18next';

export default function EditTeam() {
  const { t } = useTranslation();
  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">{t('adminModalsSidebars.editTeam')}</div>
      <p className="text-accent opacity-70">
        {t('adminModalsSidebars.editTeamContent')}
      </p>
      <div className="flex flex-col gap-y-3">
        <div>
          <label htmlFor="">{t('adminModalsSidebars.teamNLabel')}</label>
          <TextInput placeholder="Team 1" />
        </div>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.teamAdminLabel')}</label>
          <Select defaultValue="1">
            <SelectItem value="1">John Doe</SelectItem>
            <SelectItem value="2">Test One</SelectItem>
          </Select>
        </div>
        <Button className="mb-5">{t('adminModalsSidebars.createBtn')}</Button>
      </div>
    </div>
  );
}
