import { Button, Select, SelectItem, TextInput } from '@tremor/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CountrySelector, PhoneInput } from 'react-international-phone';
import { X, Upload } from 'lucide-react';

export default function EditTeamMember() {
  const { t } = useTranslation();
  const [phone, setPhone] = useState('');
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [country, setCountry] = useState('TN');

  return (
    <div className="flex flex-col h-full z-[1000]">
      <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-gray-50">
        <div>
          <h2 className="text-lg font-semibold text-primary">
            {t('adminModalsSidebars.editTeamMember')}
          </h2>
          <p className="text-sm text-gray-600 mt-1">
            {t('adminModalsSidebars.editTeamMemberContent')}
          </p>
        </div>
        <button className="p-2 hover:bg-gray-200 rounded-lg transition-colors">
          <X size={20} className="text-gray-500" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 overscroll-contain">
        <div className="flex justify-center mb-6">
          <div className="relative">
            <div className="w-24 h-24 border-2 border-dashed border-primary rounded-full bg-primary/5 flex items-center justify-center hover:bg-primary/10 transition-colors cursor-pointer">
              <div className="text-center">
                <Upload className="w-6 h-6 text-primary mx-auto mb-1" />
                <div className="text-xs text-primary font-medium">
                  {t('adminModalsSidebars.dropImgText')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-y-4">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.firstNLabel')}
            </label>
            <TextInput
              placeholder="John"
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.lastNLabel')}
            </label>
            <TextInput
              placeholder="Doe"
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.userLabel')}
            </label>
            <TextInput
              placeholder="john_doe"
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.emailLabel')}
            </label>
            <TextInput
              placeholder="hello@speedykom.de"
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.numberLabel')}
            </label>
            <PhoneInput
              inputProps={{
                style: { width: '100%', borderRadius: '8px' },
                className: 'focus:border-primary focus:ring-primary',
              }}
              defaultCountry="tn"
              value={phone}
              onChange={(phone) => setPhone(phone)}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.countryLabel')}
            </label>
            <CountrySelector
              className="rounded-lg border-gray-300 focus:border-primary focus:ring-primary"
              selectedCountry="tn"
              onSelect={({ iso2 }) => setCountry(iso2)}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-gray-700">
              {t('adminModalsSidebars.roleL')}
            </label>
            <Select defaultValue="" className="rounded-lg">
              <SelectItem value="1">Organization Admin</SelectItem>
              <SelectItem value="2">Team Admin</SelectItem>
              <SelectItem value="3">Super User</SelectItem>
            </Select>
          </div>
        </div>
      </div>

      <div className="p-6 border-t border-gray-200 bg-gray-50">
        <Button className="w-full rounded-lg bg-primary hover:bg-primary/90">
          {t('adminModalsSidebars.createBtn')}
        </Button>
      </div>
    </div>
  );
}
