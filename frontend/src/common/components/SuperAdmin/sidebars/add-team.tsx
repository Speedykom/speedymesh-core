import { useCreateTeamMutation } from '@/modules/admin/admin';
import { Button, TextInput } from '@tremor/react';
import React, { Dispatch, SetStateAction } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

export default function AddTeam({
  setSidebar,
  orgAdmin,
  parent,
}: {
  setSidebar: Dispatch<SetStateAction<boolean>>;
  orgAdmin: string;
  parent: string;
}) {
  const { t } = useTranslation();
  const [createTeam, { isLoading }] = useCreateTeamMutation();
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm();

  async function onSubmit(data: any) {
    try {
      const teamData = {
        name: data.teamName,
        admin_id: orgAdmin,
        parent: parent,
      };

      await createTeam({
        body: teamData,
      }).unwrap();
      reset();
      setSidebar(false);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.log(e);
    }
  }

  return (
    <div className="mx-3 space-y-2 mt-3">
      <div className="font-semibold">{t('adminModalsSidebars.addTeam')}</div>
      <p className="text-accent opacity-70">
        {t('adminModalsSidebars.addTeamContent')}
      </p>
      <form className="flex flex-col gap-y-3" onSubmit={handleSubmit(onSubmit)}>
        <div>
          <label htmlFor="">{t('adminModalsSidebars.teamNLabel')}</label>
          <TextInput
            placeholder="Team 1"
            id="teamName"
            {...register('teamName', {
              required: t('managementValidationFields.teamName'),
            })}
          />
          {errors.teamName && <span>{errors.teamName.message as String}</span>}
        </div>
        {/* <div>
          <label htmlFor="">{t('adminModalsSidebars.teamAdminLabel')}</label>
          <Select defaultValue="">
            <SelectItem value="1">John Doe</SelectItem>
            <SelectItem value="2">Test One</SelectItem>
          </Select>
        </div> */}
        <Button className="mb-5" disabled={isLoading}>
          {t('adminModalsSidebars.createBtn')}
        </Button>
      </form>
    </div>
  );
}
