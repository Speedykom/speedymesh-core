import { useState } from 'react';
import Drawer from '@/common/components/common/Drawer';
import {
  Button,
  TextInput,
  Select,
  SelectItem,
  MultiSelect,
  MultiSelectItem,
  TabGroup,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
} from '@tremor/react';
import { toast } from 'react-toastify';
import { useForm } from 'react-hook-form';
import {
  useCreatePipelineMutation,
  useLazyGetRessourcesQuery,
} from '../pipeline';
import { useTranslation } from 'react-i18next';
import { periods } from '@/common/utils/dhis2';
import type { Template, Period, Unit } from '../interface';
import CryptoJS from 'crypto-js';
import getConfig from 'next/config';
import { X, FileText } from 'lucide-react';
import { useCohisIntegration } from '@/hooks/useCohisIntegration';
import { CohisConnectionForm } from '@/components/cohis/CohisConnectionForm';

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
  const [selectedTabIndex, setSelectedTabIndex] = useState(0);
  const [getRessources, { isLoading: resourcesIsLoading }] =
    useLazyGetRessourcesQuery();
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
    dataElements: [] as string[],
  };
  const [allResourcesData, setAllResourcesData] = useState<{
    organisationUnitLevels: Unit[];
    dataElements: Unit[];
  }>({
    organisationUnitLevels: [],
    dataElements: [],
  });
  const [formData, setFormData] = useState(initialState);
  const [errors, setErrors] = useState({
    name: '',
    description: '',
    urlName: '',
    userName: '',
    password: '',
    orgUnitLevel: '',
    period: '',
    dataElements: '',
  });
  const [connexionErrors, setConnexionErrors] = useState({
    userName: '',
    password: '',
    urlName: '',
  });
  const [disabledFields, setDisabledFields] = useState(true);

  const {
    isConnecting: cohisConnecting,
    isConnected: cohisConnected,
    datasets: cohisDatasets,
    validationErrors: cohisValidationErrors,
    testConnection: testCohisConnection,
    reset: resetCohisConnection,
  } = useCohisIntegration();

  const [cohisConfig, setCohisConfig] = useState({
    token: '',
    baseUrl: '',
  });

  const [selectedCohisDatasets, setSelectedCohisDatasets] = useState<string[]>(
    []
  );

  let condition = false;
  let isCohis = false;
  if (template) {
    condition =
      false;
    isCohis = template.name.toLowerCase().includes('cohis');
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
    if (key === 'userName' || key === 'password' || key === 'urlName') {
      setConnexionErrors((prevConnexionErrors) => ({
        ...prevConnexionErrors,
        [key]: value ? '' : prevConnexionErrors[key],
      }));
    }
  };
  const [addPipeline, { isLoading }] = useCreatePipelineMutation();
  const { t } = useTranslation();
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;
  const { publicRuntimeConfig } = getConfig();
  const encryptPassword = (password: string) => {
    try {
      const keyHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_HEX_KEY;
      const ivHex = publicRuntimeConfig.NEXT_PUBLIC_PASSWORD_IVHEX;
      const key = CryptoJS.enc.Hex.parse(keyHex);
      const iv = CryptoJS.enc.Hex.parse(ivHex);
      const encryptedPassword = CryptoJS.AES.encrypt(password, key, {
        iv: iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      }).toString();
      return encryptedPassword;
    } catch (error) {
      toast.error('Error encrypting password', { position: 'top-right' });
      return;
    }
  };
  const validateConnexion = () => {
    let validConnexion = true;
    const newConnexionErrors = {
      userName: '',
      password: '',
      urlName: '',
    };
    if (!formData.urlName) {
      newConnexionErrors.urlName = t(
        'pipeline.add.connection.urlRequiredConnection'
      );
      validConnexion = false;
    }
    if (!formData.userName) {
      newConnexionErrors.userName = t(
        'pipeline.add.connection.userNameRequiredConnection'
      );
      validConnexion = false;
    } else if (!permittedCharactersRegex.test(formData.userName)) {
      newConnexionErrors.userName = t('pipeline.validation.invalidUserName');
      validConnexion = false;
    }
    if (!formData.password) {
      newConnexionErrors.password = t(
        'pipeline.add.connection.passwordRequiredConnection'
      );
      validConnexion = false;
    } else if (!permittedCharactersRegex.test(formData.password)) {
      newConnexionErrors.password = t('pipeline.validation.InvalidPassword');
      validConnexion = false;
    }
    setConnexionErrors(newConnexionErrors);
    return validConnexion;
  };
  const validateForm = () => {
    let valid = true;
    const newErrors: typeof errors = {
      name: '',
      description: '',
      urlName: '',
      userName: '',
      password: '',
      orgUnitLevel: '',
      period: '',
      dataElements: '',
    };
    if (!formData.name) {
      newErrors.name = t('pipeline.validation.pipelineNameRequired');
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.name)) {
      newErrors.name = t('pipeline.validation.pipelineInvalidName');
      valid = false;
    }
    if (!formData.description) {
      newErrors.description = t('pipeline.validation.descriptionRequired');
      valid = false;
    }
    if (condition && selectedTabIndex == 1) {
      if (!formData.urlName) {
        newErrors.urlName = t('pipeline.validation.urlRequired');
        valid = false;
      }
      if (!formData.userName) {
        newErrors.userName = t('pipeline.validation.usernameRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.userName)) {
        newErrors.userName = t('pipeline.validation.invalidUserName');
        valid = false;
      }
      if (!formData.password) {
        newErrors.password = t('pipeline.validation.passwordRequired');
        valid = false;
      } else if (!permittedCharactersRegex.test(formData.password)) {
        newErrors.password = t('pipeline.validation.InvalidPassword');
        valid = false;
      }

      if (!formData.orgUnitLevel) {
        newErrors.orgUnitLevel = t('pipeline.validation.orgUnitLevelRequired');
        valid = false;
      }
      if (!formData.period) {
        newErrors.period = t('pipeline.validation.periodRequired');
        valid = false;
      }
      if (!formData.dataElements || formData.dataElements.length === 0) {
        newErrors.dataElements = t('pipeline.validation.dataElementsRequired');
        valid = false;
      }
    }
    if (isCohis) {
      if (!cohisConnected) {
        toast.error(
          t(
            'cohisIntegration.connectionRequired',
            'Please establish COHIS connection first'
          ),
          {
            position: 'top-right',
          }
        );
        valid = false;
      }
      if (selectedCohisDatasets.length === 0) {
        toast.error(
          t(
            'cohisIntegration.datasetRequired',
            'Please select at least one dataset'
          ),
          {
            position: 'top-right',
          }
        );
        valid = false;
      }
    }

    setErrors(newErrors);
    return valid;
  };

  const onConnexion = async () => {
    const validResponse = validateConnexion();
    if (!validResponse) return;
    try {
      const encryptedPassword = encryptPassword(formData.password);
      const responseOrgUnitsLevels = await getRessources({
        resource: 'organisationUnitLevels',
        base_url: formData.urlName,
        username: formData.userName,
        password: encryptedPassword,
      }).unwrap();
      const responseDataElements = await getRessources({
        resource: 'dataElements',
        base_url: formData.urlName,
        username: formData.userName,
        password: encryptedPassword,
      }).unwrap();
      if (responseOrgUnitsLevels && responseDataElements) {
        toast.success('Connexion established', { position: 'top-right' });
        setAllResourcesData({
          organisationUnitLevels: responseOrgUnitsLevels.organisationUnitLevels,
          dataElements: responseDataElements.dataElements,
        });
        setDisabledFields(false);
        setConnexionErrors({
          userName: '',
          password: '',
          urlName: '',
        });
      }
    } catch (error) {
      toast.error('Connexion failed', { position: 'top-right' });
      setDisabledFields(true);
    }
  };
  const onFinish = () => {
    const validResponse = validateForm();
    if (!validResponse) return;
    const payload: any = {
      name: formData.name,
      description: formData.description,
      template: template.name,
    };
    if (condition) {
      const encryptedPassword = encryptPassword(formData.password);
      Object.assign(payload, {
        urlName: formData.urlName,
        userName: formData.userName,
        password: encryptedPassword,
        orgUnitLevel: formData.orgUnitLevel,
        period: formData.period,
        dataElements: formData.dataElements,
      });
    } else if (isCohis) {
      Object.assign(payload, {
        cohisToken: cohisConfig.token,
        cohisBaseUrl: cohisConfig.baseUrl,
        cohisDatasets: selectedCohisDatasets,

        cohisDataset:
          selectedCohisDatasets.length > 0
            ? selectedCohisDatasets[0]
            : undefined,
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
      toast.success(t('pipeline.add.pipelineCreatedSuccessfully'), {
        position: 'top-right',
      });
      cancel();
      refetch();
    });
  };

  const cancel = () => {
    setFormData(initialState);
    setErrors({
      name: '',
      description: '',
      urlName: '',
      userName: '',
      password: '',
      orgUnitLevel: '',
      period: '',
      dataElements: '',
    });
    setConnexionErrors({
      userName: '',
      password: '',
      urlName: '',
    });
    setDisabledFields(true);
    setSelectedTabIndex(0);

    if (isCohis) {
      setCohisConfig({ token: '', baseUrl: '' });
      setSelectedCohisDatasets([]);
      resetCohisConnection();
    }
    reset();
    onClose();
  };

  const footer = (
    <div className="flex flex-col sm:flex-row justify-start space-y-2 sm:space-y-0 sm:space-x-2 px-6 py-4 bg-gray-50 border-t border-gray-200">
      {/* Keep this stable element identifier. */}
      <Button
        data-testid="submit-button"
        type="submit"
        loading={isLoading}
        disabled={
          isLoading ||
          (isCohis && (!cohisConnected || selectedCohisDatasets.length === 0))
        }
        className="w-full sm:w-auto bg-primary hover:bg-primary/90 border-0 text-white font-medium px-6 py-2.5 rounded-lg transition-colors duration-200 shadow-sm"
        onClick={handleSubmit(onFinish)}
      >
        {t('buttons.submit')}
      </Button>
      {/* Keep this stable element identifier. */}
      <Button
        data-testid="cancel-button"
        onClick={cancel}
        className="w-full sm:w-auto bg-white hover:bg-gray-50 text-gray-700 border border-gray-300 font-medium px-6 py-2.5 rounded-lg transition-colors duration-200"
      >
        {t('buttons.cancel')}
      </Button>
    </div>
  );

  const customHeader = (
    <div className="flex items-center justify-between p-6 border-b border-gray-200 bg-white">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
          <FileText className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-gray-900">
            {t('pipeline.actions.addPipeline')}
          </h2>
          <p className="text-sm text-gray-500">Create a new data pipeline</p>
        </div>
      </div>
      <button
        onClick={cancel}
        className="p-2 hover:bg-gray-100 rounded-lg transition-colors duration-200 group"
      >
        <X className="w-5 h-5 text-gray-400 group-hover:text-gray-600" />
      </button>
    </div>
  );

  return (
    <Drawer
      title=""
      isOpen={state}
      onClose={cancel}
      placement="right"
      width={400}
      footer={footer}
      customHeader={customHeader}
    >
      {/* Keep this stable element identifier. */}
      <div className="p-6" data-testid="pipeline-form">
        {condition && (
          <TabGroup
            index={selectedTabIndex}
            onIndexChange={setSelectedTabIndex}
          >
            <TabList className="flex border border-gray-200 rounded-lg p-1 bg-gray-50 mb-6">
              <Tab className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none rounded-md transition-colors duration-200 data-[selected]:bg-white data-[selected]:text-primary data-[selected]:shadow-sm">
                {t('pipeline.simplePipeline')}
              </Tab>
              <Tab className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none rounded-md transition-colors duration-200 data-[selected]:bg-white data-[selected]:text-primary data-[selected]:shadow-sm">
                {t('pipeline.advancedPipeline')}
              </Tab>
            </TabList>
            <TabPanels>
              {/* Simple Pipeline Tab */}
              <TabPanel>
                <div className="space-y-6">
                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="name"
                    >
                      {t('pipeline.add.name')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.name}
                      placeholder={t('pipeline.add.enterName')}
                      onChange={(e) =>
                        handleInputChange('name', e.target.value)
                      }
                    />
                    {errors.name && (
                      <p className="text-red-500 text-sm mt-1">{errors.name}</p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="template"
                    >
                      {t('pipeline.add.template')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      id="template"
                      disabled
                      placeholder={template?.name}
                      className="w-full rounded-lg bg-gray-50 border-gray-200"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="description"
                    >
                      Description <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.description}
                      placeholder={t('pipeline.add.descPlaceholder')}
                      onChange={(e) =>
                        handleInputChange('description', e.target.value)
                      }
                    />
                    {errors.description && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.description}
                      </p>
                    )}
                  </div>
                </div>
              </TabPanel>

              <TabPanel>
                <div className="space-y-6">
                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="name"
                    >
                      {t('pipeline.add.name')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.name}
                      placeholder={t('pipeline.add.enterName')}
                      onChange={(e) =>
                        handleInputChange('name', e.target.value)
                      }
                    />
                    {errors.name && (
                      <p className="text-red-500 text-sm mt-1">{errors.name}</p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="template"
                    >
                      {t('pipeline.add.template')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      id="template"
                      disabled
                      placeholder={template?.name}
                      className="w-full rounded-lg bg-gray-50 border-gray-200"
                    />
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="description"
                    >
                      Description <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.description}
                      placeholder={t('pipeline.add.descPlaceholder')}
                      onChange={(e) =>
                        handleInputChange('description', e.target.value)
                      }
                    />
                    {errors.description && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.description}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="urlName"
                    >
                      {t('pipeline.add.urlName')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <TextInput
                      data-testid="pipeline-url-input"
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.urlName}
                      placeholder={t('pipeline.add.enterURL')}
                      onChange={(e) =>
                        handleInputChange('urlName', e.target.value)
                      }
                    />
                    {(errors.urlName || connexionErrors.urlName) && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.urlName || connexionErrors.urlName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="userName"
                    >
                      {t('user.username')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <TextInput
                      type="text"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.userName}
                      placeholder={t('user.enterUserName')}
                      onChange={(e) =>
                        handleInputChange('userName', e.target.value)
                      }
                    />
                    {(errors.userName || connexionErrors.userName) && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.userName || connexionErrors.userName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="password"
                    >
                      {t('user.password')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <TextInput
                      type="password"
                      className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                      value={formData.password}
                      placeholder={t('user.enterPassword')}
                      onChange={(e) =>
                        handleInputChange('password', e.target.value)
                      }
                    />
                    {(errors.password || connexionErrors.password) && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.password || connexionErrors.password}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-center">
                    <Button
                      type="button"
                      loading={resourcesIsLoading}
                      disabled={resourcesIsLoading}
                      className="bg-primary hover:bg-primary/90 border-0 text-white font-medium px-8 py-2.5 rounded-lg transition-colors duration-200 shadow-sm"
                      onClick={onConnexion}
                    >
                      {resourcesIsLoading ? 'Connecting...' : 'Test Connection'}
                    </Button>
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="orgUnitLevel"
                    >
                      {t('pipeline.add.orgUnitLevel')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <Select
                      disabled={disabledFields}
                      placeholder={t('pipeline.add.selectOrgUnit')}
                      value={formData.orgUnitLevel}
                      onValueChange={(value) =>
                        handleInputChange('orgUnitLevel', value)
                      }
                      className="rounded-lg"
                    >
                      {allResourcesData?.organisationUnitLevels?.map(
                        (unit: Unit) => (
                          <SelectItem key={unit.id} value={unit.id}>
                            {t(unit.displayName)}
                          </SelectItem>
                        )
                      )}
                    </Select>
                    {errors.orgUnitLevel && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.orgUnitLevel}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="period"
                    >
                      {t('pipeline.add.period')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <Select
                      disabled={disabledFields}
                      placeholder={t('pipeline.add.selectPeriod')}
                      value={formData.period}
                      onValueChange={(value) =>
                        handleInputChange('period', value)
                      }
                      className="rounded-lg"
                    >
                      {periods.map((period: Period) => (
                        <SelectItem key={period.value} value={period.value}>
                          {t(period.label)}
                        </SelectItem>
                      ))}
                    </Select>
                    {errors.period && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.period}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      className="block text-sm font-medium text-gray-700 mb-2"
                      htmlFor="dataElements"
                    >
                      {t('pipeline.add.dataElements')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <MultiSelect
                      disabled={disabledFields}
                      placeholder={t('pipeline.add.selectDataElements')}
                      value={formData.dataElements}
                      onValueChange={(value: any) =>
                        handleInputChange('dataElements', value)
                      }
                      className="w-full rounded-lg border-gray-300 shadow-sm focus:border-primary focus:ring-primary"
                    >
                      {allResourcesData?.dataElements?.map((unit: Unit) => (
                        <MultiSelectItem key={unit.id} value={unit.id}>
                          {t(unit.displayName)}
                        </MultiSelectItem>
                      ))}
                    </MultiSelect>
                    {errors.dataElements && (
                      <p className="text-red-500 text-sm mt-1">
                        {errors.dataElements}
                      </p>
                    )}
                  </div>
                </div>
              </TabPanel>
            </TabPanels>
          </TabGroup>
        )}

        {!condition && !isCohis && (
          <div className="space-y-6">
            <div>
              <label
                className="block text-sm font-medium text-gray-700 mb-2"
                htmlFor="name"
              >
                {t('pipeline.add.name')} <span className="text-red-500">*</span>
              </label>
              <input
                data-testid="pipeline-name-input"
                type="text"
                className="mt-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                value={formData.name}
                placeholder={t('pipeline.add.enterName')}
                onChange={(e) => handleInputChange('name', e.target.value)}
              />
              {errors.name && (
                <p className="text-red-500 text-sm mt-1">{errors.name}</p>
              )}
            </div>

            <div>
              <label
                className="block text-sm font-medium text-gray-700 mb-2"
                htmlFor="template"
              >
                {t('pipeline.add.template')}{' '}
                <span className="text-red-500">*</span>
              </label>
              <TextInput
                id="template"
                disabled
                placeholder={template?.name}
                className="w-full rounded-lg bg-gray-50 border-gray-200"
              />
            </div>

            <div>
              <label
                className="block text-sm font-medium text-gray-700 mb-2"
                htmlFor="description"
              >
                Description <span className="text-red-500">*</span>
              </label>
              <input
                data-testid="pipeline-description-input"
                type="text"
                className="mt-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-normal text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                value={formData.description}
                placeholder={t('pipeline.add.descPlaceholder')}
                onChange={(e) =>
                  handleInputChange('description', e.target.value)
                }
              />
              {errors.description && (
                <p className="text-red-500 text-sm mt-1">
                  {errors.description}
                </p>
              )}
            </div>
          </div>
        )}

        {isCohis && (
          <div className="space-y-6">
            <div className="space-y-6">
              <div>
                <label
                  className="block text-sm font-medium text-gray-700 mb-2"
                  htmlFor="name"
                >
                  {t('pipeline.add.name')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <TextInput
                  type="text"
                  className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                  value={formData.name}
                  placeholder={t('pipeline.add.enterName')}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                />
                {errors.name && (
                  <p className="text-red-500 text-sm mt-1">{errors.name}</p>
                )}
              </div>
              <div>
                <label
                  className="block text-sm font-medium text-gray-700 mb-2"
                  htmlFor="template"
                >
                  {t('pipeline.add.template')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <TextInput
                  id="template"
                  disabled
                  placeholder={template?.name}
                  className="w-full rounded-lg bg-gray-50 border-gray-200"
                />
              </div>
              <div>
                <label
                  className="block text-sm font-medium text-gray-700 mb-2"
                  htmlFor="description"
                >
                  {t('pipeline.add.description')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                <TextInput
                  type="text"
                  className="w-full rounded-lg border-gray-300 focus:border-primary focus:ring-primary shadow-sm"
                  value={formData.description}
                  placeholder={t('pipeline.add.descPlaceholder')}
                  onChange={(e) =>
                    handleInputChange('description', e.target.value)
                  }
                />
                {errors.description && (
                  <p className="text-red-500 text-sm mt-1">
                    {errors.description}
                  </p>
                )}
              </div>
            </div>

            <div className="border-t border-gray-200 pt-6">
              <CohisConnectionForm
                config={cohisConfig}
                onConfigChange={setCohisConfig}
                onTestConnection={async () => {
                  await testCohisConnection(cohisConfig);
                }}
                isConnecting={cohisConnecting}
                isConnected={cohisConnected}
                validationErrors={cohisValidationErrors}
                datasets={cohisDatasets}
                selectedDatasets={selectedCohisDatasets}
                onDatasetSelect={setSelectedCohisDatasets}
              />
            </div>
          </div>
        )}
      </div>
    </Drawer>
  );
};
