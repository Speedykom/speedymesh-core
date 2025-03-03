import { useState } from 'react';
import Drawer from '@/common/components/common/Drawer';
import { Button, TextInput, Select, SelectItem } from '@tremor/react';
import { toast } from 'react-toastify';
import { useForm } from 'react-hook-form';
import { useCreatePipelineMutation } from '../pipeline';
import { useTranslation } from 'react-i18next';
import { orgUnits, periods } from '@/common/utils/dhis2';

interface Template {
  name: string;
}

interface Selection {
  value: string;
  label: string;
}

interface AddPipelineProps {
  state: boolean;
  onClose: () => void;
  template: Template;
  refetch: () => void;
}

export const AddPipeline = ({
  state,
  onClose,
  template,
  refetch,
}: AddPipelineProps) => {
  const { reset, handleSubmit } = useForm({
    mode: 'onChange',
  });
  const initialState = {
    name: '',
    description: '',
    urlName: '',
    userName: '',
    password: '',
    orgUnitLevel: '',
    period: '',
  };
  const [formData, setFormData] = useState(initialState);
  const [errors, setErrors] = useState({ ...initialState });
  let condition = false;
  if (template) {
    condition = template.name.includes('DHIS2');
  }
  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prevData) => ({
      ...prevData,
      [key]: value,
    }));
    setErrors((prevErrors) => ({
      ...prevErrors,
      [key]: value ? '' : prevErrors[key],
    }));
  };
  const [addPipeline, { isLoading }] = useCreatePipelineMutation();
  const { t } = useTranslation();
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;
  const validateForm = () => {
    let valid = true;
    const newErrors: typeof errors = { ...initialState };
    if (!formData.name) {
      newErrors.name = t('pipelineNameRequired');
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.name)) {
      newErrors.name = t('pipelineInvalidName');
      valid = false;
    }
    if (!formData.description) {
      newErrors.description = t('descriptionRequired');
      valid = false;
    }
    if (condition) {
      if (!formData.urlName) {
        newErrors.urlName = t('urlRequired');
        valid = false;
      }
      if (!formData.userName) {
        newErrors.userName = t('username_Required');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.userName)) {
        newErrors.userName = t('unvalidUserName');
        valid = false;
      }
      if (!formData.password) {
        newErrors.password = t('passwordRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.password)) {
        newErrors.password = t('InvalidPassword');
        valid = false;
      }

      if (!formData.orgUnitLevel) {
        newErrors.orgUnitLevel = t('orgUnitLevelRequired');
        valid = false;
      }
      if (!formData.period) {
        newErrors.period = t('periodRequired');
        valid = false;
      }
    }
    setErrors(newErrors);
    return valid;
  };

  const onFinish = (value: any) => {
    const validResponse = validateForm();
    if (!validResponse) return;
    const payload: any = {
      name: formData.name,
      description: formData.description,
      template: template.name,
    };
    if (condition) {
      Object.assign(payload, {
        urlName: formData.urlName,
        userName: formData.userName,
        password: formData.password,
        orgUnitLevel: formData.orgUnitLevel,
        period: formData.period,
      });
    }
    addPipeline(payload).then((res: any) => {
      if (res.error) {
        if (
          res.error.message &&
          res.error.message.startsWith('A pipeline with the name') &&
          res.error.message.endsWith('already exists.')
        ) {
          toast.error('Pipeline with the same name exists', {
            position: 'top-right',
          });
        } else {
          toast.error(res.error.message || 'An unexpected error occurred', {
            position: 'top-right',
          });
        }
        return;
      }
      toast.success(t('pipelineCreatedSuccessfully'), {
        position: 'top-right',
      });
      cancel();
      refetch();
    });
  };

  const cancel = () => {
    setFormData(initialState);
    setErrors(initialState);
    reset();
    onClose();
  };

  const footer = (
    <div className="flex justify-start space-x-2 px-3 mb-3">
      <Button
        type="submit"
        loading={isLoading}
        disabled={isLoading}
        className="bg-primary border-0 mt-4"
        onClick={handleSubmit((values: any) => onFinish(values))}
      >
        {t('submit')}
      </Button>
      <Button
        onClick={cancel}
        className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
      >
        {t('cancel')}
      </Button>
    </div>
  );

  return (
    <Drawer
      title={t('addPipeline')}
      isOpen={state}
      onClose={cancel}
      placement="right"
      width={350}
      footer={footer}
    >
      <div className="w-96 px-3">
        <div className="relative w-full mb-3">
          <label
            className="block text-blueGray-600 text-xs font-bold mb-2"
            htmlFor="name"
          >
            {t('name')}*
          </label>
          <TextInput
            type="text"
            className="w-full h-12"
            value={formData.name}
            placeholder={t('enterName')}
            onChange={(e) => handleInputChange('name', e.target.value)}
          />
          {errors.name && (
            <p className="text-red-500 text-xs mt-1">{errors.name}</p>
          )}
        </div>
        <div className="relative w-full mb-3">
          <label
            className="block text-blueGray-600 text-xs font-bold mb-2"
            htmlFor="template"
          >
            {t('template')}*
          </label>
          <TextInput
            id="template"
            disabled
            placeholder={template?.name}
            className="w-full"
          />
        </div>
        <div className="relative w-full mb-3">
          <label
            className="block text-blueGray-600 text-xs font-bold mb-2"
            htmlFor="descriptiond"
          >
            Description*
          </label>
          <TextInput
            type="text"
            className="w-full h-12"
            value={formData.description}
            placeholder={t('descPlaceholder')}
            onChange={(e) => handleInputChange('description', e.target.value)}
          />
          {errors.description && (
            <p className="text-red-500 text-xs mt-1">{errors.description}</p>
          )}
        </div>
        {condition && (
          <>
            <div className="relative w-full mb-3">
              <label
                className="block text-blueGray-600 text-xs font-bold mb-2"
                htmlFor="urlName"
              >
                {t('urlName')}*
              </label>
              <TextInput
                type="text"
                className="w-full h-12"
                value={formData.urlName}
                placeholder={t('enterURL')}
                onChange={(e) => handleInputChange('urlName', e.target.value)}
              />
              {errors.urlName && (
                <p className="text-red-500 text-xs mt-1">{errors.urlName}</p>
              )}
            </div>
            <div className="relative w-full mb-3">
              <label
                className="block text-blueGray-600 text-xs font-bold mb-2"
                htmlFor="userName"
              >
                {t('user.username')}*
              </label>
              <TextInput
                type="text"
                className="w-full h-12"
                value={formData.userName}
                placeholder={t('enterUserName')}
                onChange={(e) => handleInputChange('userName', e.target.value)}
              />
              {errors.userName && (
                <p className="text-red-500 text-xs mt-1">{errors.userName}</p>
              )}
            </div>
            <div className="relative w-full mb-3">
              <label
                className="block text-blueGray-600 text-xs font-bold mb-2"
                htmlFor="password"
              >
                {t('password')}*
              </label>
              <TextInput
                type="password"
                className="w-full h-12"
                value={formData.password}
                placeholder={t('enterPassword')}
                onChange={(e) => handleInputChange('password', e.target.value)}
              />
              {errors.password && (
                <p className="text-red-500 text-xs mt-1">{errors.password}</p>
              )}
            </div>
            <div>
              {' '}
              <label
                className="block text-blueGray-600 text-xs font-bold mb-2"
                htmlFor="orgUnitLevel"
              >
                {t('orgUnitLevel')}*
              </label>
              <Select
                placeholder={t('selectOrgUnit')}
                value={formData.orgUnitLevel}
                onValueChange={(value) =>
                  handleInputChange('orgUnitLevel', value)
                }
              >
                {orgUnits.map((unit: Selection) => (
                  <SelectItem key={unit.value} value={unit.value}>
                    {t(unit.label)}{' '}
                  </SelectItem>
                ))}
              </Select>
              {errors.orgUnitLevel && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.orgUnitLevel}
                </p>
              )}
            </div>
            <div>
              {' '}
              <label
                className="block text-blueGray-600 text-xs font-bold mb-2 mt-2"
                htmlFor="period"
              >
                {t('period')}*
              </label>
              <Select
                className="mb-3"
                placeholder={t('selectPeriod')}
                value={formData.period}
                onValueChange={(value) => handleInputChange('period', value)}
              >
                {periods.map((period: Selection) => (
                  <SelectItem key={period.value} value={period.value}>
                    {t(period.label)}
                  </SelectItem>
                ))}
              </Select>
              {errors.period && (
                <p className="text-red-500 text-xs mt-1 mb-4">
                  {errors.period}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
};
