import React from 'react';
import Drawer from '@/common/components/common/Drawer';
import {
  Button,
  SearchSelect,
  SearchSelectItem,
  Textarea,
  TextInput,
} from '@tremor/react';
import { useForm, Controller } from 'react-hook-form';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';

interface AddDataContractProps {
  panelState: boolean;
  closePanel: () => void;
}

export const AddDataContract = ({
  panelState,
  closePanel,
}: AddDataContractProps) => {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const owners: string[] = ['User1', 'User2', 'User3'];

  const footer = (
    <div className="space-x-2 p-2">
      <Button
        className="bg-prim text-white border-0 hover:bg-prim-hover"
        disabled={!!errors.dataContractName}
        onClick={handleSubmit((values) => {
          if (!permittedCharactersRegex.test(values.dataContractName)) {
            toast.error(
              t('dataContract.createDataContract.invalidContractName')
            );
            return;
          }
          // TODO: Add API call to create data contract
        })}
      >
        {t('dataContract.createDataContract.submitButton')}{' '}
      </Button>
      <Button
        className="bg-blue-100 px-4 py-2 text-sm text-blue-900 hover:bg-blue-200 border-0"
        onClick={closePanel}
      >
        {t('dataContract.createDataContract.cancelButton')}
      </Button>
    </div>
  );

  return (
    <Drawer
      title={t('dataContract.createDataContract.drawerTitle')}
      isOpen={panelState}
      onClose={closePanel}
      placement="right"
      width={350}
      footer={footer}
    >
      <div className="w-96 px-3">
        <div className="flex flex-col space-y-3">
          {/* Title */}
          <div>
            <label>
              {t('dataContract.createDataContract.dataContractTitleLabel')}
            </label>
            <TextInput
              {...register('dataContractTitle', {
                required: true,
                pattern: {
                  value: permittedCharactersRegex,
                  message: t(
                    'dataContract.createDataContract.invaliddataContractTitle'
                  ),
                },
              })}
              error={!!errors.dataContractTitle}
              errorMessage={errors?.dataContractTitle?.message?.toString()}
              type="text"
              className="w-full h-12"
              placeholder={t(
                'dataContract.createDataContract.dataContractTitleLabel'
              )}
            />
          </div>

          {/* Version */}
          <div>
            <label>
              {t('dataContract.createDataContract.dataContractVersionLabel')}
            </label>
            <TextInput
              {...register('dataContractTitle', {
                required: true,
              })}
              error={!!errors.dataContractTitle}
              errorMessage={errors?.dataContractTitle?.message?.toString()}
              type="text"
              className="w-full h-12"
              placeholder={t(
                'dataContract.createDataContract.dataContractVersionLabel'
              )}
            />
          </div>

          {/* Select Owners options */}
          <div>
            <label>
              {t('dataContract.createDataContract.dataContractOwnerLabel')}
            </label>
            <Controller
              name="dataContractOwner"
              control={control}
              defaultValue={''}
              render={({ field }) => (
                <SearchSelect
                  {...field}
                  placeholder={t(
                    'dataContract.createDataContract.dataContractOwnerLabel'
                  )}
                >
                  {/* Map through owners and add each one as an option */}
                  {owners.map((owner) => (
                    <SearchSelectItem key={owner} value={owner}>
                      {owner}
                    </SearchSelectItem>
                  ))}
                </SearchSelect>
              )}
            />
          </div>

          {/* Description */}
          <div>
            <label>
              {t(
                'dataContract.createDataContract.dataContractDescriptionLabel'
              )}
            </label>
            <Textarea
              {...register('dataContractDescription', {
                required: true,
              })}
              maxLength={100}
              error={!!errors.dataContractDescription}
              errorMessage={errors?.dataContractDescription?.message?.toString()}
              className="w-full h-12"
              placeholder={t(
                'dataContract.createDataContract.dataContractDescriptionLabel'
              )}
            />
          </div>
        </div>
      </div>
    </Drawer>
  );
};
