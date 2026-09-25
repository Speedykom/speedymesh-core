import React, { useState } from 'react';
import Drawer from '@/common/components/ui/Drawer';
import { schedule_intervals } from '@/common/utils/process';
import { DatePicker } from '@tremor/react';
import { useForm, Controller } from 'react-hook-form';
import { useCreateProcessMutation } from '../process';
import { DagForm } from '../interface';
import { PaginatedResponse, PipelineData } from '@/modules/pipeline/interface';
import { QueryActionCreatorResult } from '@reduxjs/toolkit/dist/query/core/buildInitiate';
import { useTranslation } from 'react-i18next';
import punycode from 'punycode';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import Button from '@/common/components/ui/Button';
import Input from '@/common/components/ui/Input/Input';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';

interface AddProcessProps {
  pipelineList: PaginatedResponse<PipelineData>;
  refetch: () => QueryActionCreatorResult<any>;
  panelState: boolean;
  closePanel: () => void;
}

export const AddProcess = ({
  pipelineList,
  refetch,
  panelState,
  closePanel,
}: AddProcessProps) => {
  const {
    register,
    handleSubmit,
    control,
    setValue,
    setError,
    formState: { errors },
  } = useForm({ mode: 'onChange' });
  const { t } = useTranslation();
  const [createdProcess, setCreatedProcess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [createProcess] = useCreateProcessMutation();
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const footer = (
    <div className="space-x-2 p-2">
      <Button
        disabled={!!errors.processName}
        onClick={handleSubmit((values) => {
          setSubmitError(null);
          if (!permittedCharactersRegex.test(values.processName)) {
            setError('processName', {
              message: t('addProcess.invalidProcessName'),
            });
            return;
          }
          values.date.setHours(12, 0, 0);
          const encodedId = punycode.toASCII(values.processName);
          createProcess({
            name: values.processName,
            id: encodedId,
            pipeline: values.pipelineTemplate,
            // sending date without seconds because the backend is python3.9
            // and it can not handle seconds in isoString
            date: values.date.toISOString().split('T')[0],
            schedule_interval: values.scheduleInterval,
            description: values.description,
          } as DagForm)
            .unwrap()
            .then(() => {
              // WARNING !!!
              // The only reason why we're using setTimeout
              // is because Airflow takes time to rescan the dags directory
              // NEED TO BE CHANGED !!!
              setTimeout(refetch, 1000);
              setCreatedProcess(values.processName);
              closePanel();
            })
            .catch(() => {
              setSubmitError(t('addProcess.errorMessage'));
            });
        })}
      >
        {t('buttons.submit')}{' '}
      </Button>
      <Button variant="neutral" onClick={closePanel}>
        {t('buttons.cancel')}
      </Button>
    </div>
  );

  return (
    <>
      <Drawer
        title={t('addProcess.title')}
        isOpen={panelState}
        onClose={closePanel}
        placement="right"
        width={350}
        footer={footer}
      >
        <div className="w-96 px-3">
          <div className="flex flex-col space-y-3">
            {submitError && (
              <InlineAlert
                variant="error"
                message={submitError}
                onDismiss={() => setSubmitError(null)}
              />
            )}
            <div>
              <label>{t('addProcess.title')}</label>
              <Input
                {...register('processName', {
                  required: true,
                  pattern: {
                    value: permittedCharactersRegex,
                    message: t('addProcess.invalidProcessName'),
                  },
                })}
                error={errors?.processName?.message?.toString()}
                type="text"
                inputClassName="h-12"
                placeholder={t('addProcess.processChainLabel')}
              />
            </div>
            <div>
              <label>{t('addProcess.pipelineTemplateLabel')}</label>
              <Controller
                name="pipelineTemplate"
                control={control}
                defaultValue={''}
                render={({ field }) => (
                  <Dropdown
                    value={field.value || null}
                    onChange={field.onChange}
                    placeholder={t('addProcess.pipelineTemplateLabel')}
                    searchable
                    options={pipelineList.data
                      .filter((pipeline) => pipeline.check_status === 'success')
                      .map((pipeline) => ({
                        value: pipeline.name,
                        label: pipeline.name,
                      }))}
                  />
                )}
              />
            </div>

            <div>
              <label>
                <div>{t('addProcess.startDateLabel')}</div>
                <div className="p-1 pb-2">
                  <p className="text-sm italic">{t('addProcess.note')}</p>
                </div>
              </label>
              <Controller
                name="date"
                control={control}
                render={({ field }) => {
                  // eslint-disable-next-line @typescript-eslint/no-unused-vars
                  const { ...rest } = field;
                  return (
                    <DatePicker
                      {...rest}
                      minDate={new Date()}
                      onValueChange={(v) => {
                        // the backend is using python 3.9 and it does not support iso string with milliseconds
                        setValue('date', v);
                      }}
                      placeholder={t('addProcess.selectDate')}
                    />
                  );
                }}
              />
            </div>

            <div>
              <label>{t('addProcess.scheduleIntervalLabel')}</label>
              <Controller
                name="scheduleInterval"
                control={control}
                defaultValue={''}
                render={({ field }) => (
                  <Dropdown
                    value={field.value || null}
                    onChange={field.onChange}
                    placeholder={t('addProcess.scheduleIntervalPlaceholder')}
                    searchable
                    options={schedule_intervals.map((interval) => ({
                      value: interval,
                      label: interval,
                    }))}
                  />
                )}
              />
            </div>

            <div>
              <label>{t('addProcess.descriptionLabel')}</label>
              <Input
                {...register('description', { required: true })}
                placeholder={t('addProcess.descriptionPlaceholder')}
              />
            </div>
          </div>
        </div>
      </Drawer>
      {createdProcess && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('addProcess.successTitle')}
          message={t('addProcess.successMessage')}
          detail={createdProcess}
          confirmLabel={t('buttons.close')}
          onClose={() => setCreatedProcess(null)}
        />
      )}
    </>
  );
};
