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
import { Template, Period, Unit } from '../interface';
import CryptoJS from 'crypto-js';
import getConfig from 'next/config';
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

  // COHIS integration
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
      newConnexionErrors.urlName = t('urlRequiredConnexion');
      validConnexion = false;
    }
    if (!formData.userName) {
      newConnexionErrors.userName = t('userNameRequiredConnexion');
      validConnexion = false;
    } else if (!permittedCharactersRegex.test(formData.userName)) {
      newConnexionErrors.userName = t('unvalidUserName');
      validConnexion = false;
    }
    if (!formData.password) {
      newConnexionErrors.password = t('passwordRequiredConnexion');
      validConnexion = false;
    } else if (!permittedCharactersRegex.test(formData.password)) {
      newConnexionErrors.password = t('InvalidPassword');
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

    // Basic validation for all templates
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

    // DHIS2 specific validation
    if (condition && selectedTabIndex == 1) {
      if (!formData.urlName) {
        newErrors.urlName = t('urlRequired');
        valid = false;
      }
      if (!formData.userName) {
        newErrors.userName = t('usernameRequired');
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
      if (!formData.dataElements || formData.dataElements.length === 0) {
        newErrors.dataElements = t('dataElementsRequired');
        valid = false;
      }
    }

    // COHIS specific validation
    if (isCohis) {
      if (!cohisConnected) {
        toast.error(
          t(
            'cohisIntegration.connectionRequired',
            'Please establish COHIS connection first'
          ),
          { position: 'top-right' }
        );
        valid = false;
      }
      if (selectedCohisDatasets.length === 0) {
        toast.error(
          t(
            'cohisIntegration.datasetRequired',
            'Please select at least one dataset'
          ),
          { position: 'top-right' }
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
      // DHIS2 configuration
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
      // COHIS configuration
      Object.assign(payload, {
        cohisToken: cohisConfig.token,
        cohisDatasets: selectedCohisDatasets,
        // Keep backward compatibility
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
      toast.success(t('pipelineCreatedSuccessfully'), {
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

    // Reset COHIS state
    if (isCohis) {
      setCohisConfig({ token: '' });
      setSelectedCohisDatasets([]);
      resetCohisConnection();
    }

    reset();
    onClose();
  };

  const footer = (
    <div className="flex justify-start space-x-2 px-3 mb-3">
      <Button
        type="submit"
        loading={isLoading}
        disabled={
          isLoading ||
          (isCohis && (!cohisConnected || selectedCohisDatasets.length === 0))
        }
        className="bg-primary border-0 mt-4"
        onClick={handleSubmit(onFinish)}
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
      width={200}
      footer={footer}
    >
      {condition && (
        <TabGroup index={selectedTabIndex} onIndexChange={setSelectedTabIndex}>
          <TabList className="flex border-b border-gray-300">
            <Tab className="flex-1 flex items-center justify-center px-4 py-2 text-gray-600  focus:outline-none text-center ">
              {t('simplePipeline')}
            </Tab>
            <Tab className="flex-1 flex items-center justify-center px-4 py-2 text-gray-600  focus:outline-none text-center">
              {t('advancedPipeline')}
            </Tab>
          </TabList>
          <TabPanels>
            {/* Simple Pipeline Tab */}
            <TabPanel>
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
                    onChange={(e) =>
                      handleInputChange('description', e.target.value)
                    }
                  />
                  {errors.description && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.description}
                    </p>
                  )}
                </div>
              </div>
            </TabPanel>
            {/* Advanced Pipeline Tab */}
            <TabPanel>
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
                    onChange={(e) =>
                      handleInputChange('description', e.target.value)
                    }
                  />
                  {errors.description && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.description}
                    </p>
                  )}
                </div>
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
                    onChange={(e) =>
                      handleInputChange('urlName', e.target.value)
                    }
                  />
                  {(errors.urlName || connexionErrors.urlName) && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.urlName || connexionErrors.urlName}
                    </p>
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
                    onChange={(e) =>
                      handleInputChange('userName', e.target.value)
                    }
                  />
                  {(errors.userName || connexionErrors.userName) && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.userName || connexionErrors.userName}
                    </p>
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
                    onChange={(e) =>
                      handleInputChange('password', e.target.value)
                    }
                  />
                  {(errors.password || connexionErrors.password) && (
                    <p className="text-red-500 text-xs mt-1">
                      {errors.password || connexionErrors.password}
                    </p>
                  )}
                </div>
                <div className="flex justify-center">
                  <Button
                    type="button"
                    loading={resourcesIsLoading}
                    disabled={resourcesIsLoading}
                    className="bg-primary border-0 mb-2"
                    onClick={onConnexion}
                  >
                    Connexion
                  </Button>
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
                    disabled={disabledFields}
                    placeholder={t('selectOrgUnit')}
                    value={formData.orgUnitLevel}
                    onValueChange={(value) =>
                      handleInputChange('orgUnitLevel', value)
                    }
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
                    disabled={disabledFields}
                    className="mb-3"
                    placeholder={t('selectPeriod')}
                    value={formData.period}
                    onValueChange={(value) =>
                      handleInputChange('period', value)
                    }
                  >
                    {periods.map((period: Period) => (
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
                <div>
                  <label
                    className="block text-blueGray-600 text-xs font-bold mb-2 mt-2"
                    htmlFor="dataElements"
                  >
                    {t('dataElements')}*
                  </label>
                  <MultiSelect
                    disabled={disabledFields}
                    placeholder={t('selectDataElements')}
                    value={formData.dataElements}
                    onValueChange={(value: any) =>
                      handleInputChange('dataElements', value)
                    }
                    className="w-full rounded-md border-gray-300 shadow-sm focus:border-primary focus:ring-primary mb-2"
                  >
                    {allResourcesData?.dataElements?.map((unit: Unit) => (
                      <MultiSelectItem key={unit.id} value={unit.id}>
                        {t(unit.displayName)}
                      </MultiSelectItem>
                    ))}
                  </MultiSelect>

                  {errors.dataElements && (
                    <p className="text-red-500 text-xs mt-1 mb-4">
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
        <>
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
                onChange={(e) =>
                  handleInputChange('description', e.target.value)
                }
              />
              {errors.description && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.description}
                </p>
              )}
            </div>
          </div>
        </>
      )}

      {/* COHIS Integration Form */}
      {isCohis && (
        <div className="w-full px-3">
          {/* Basic Pipeline Info */}
          <div className="mb-6">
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
                htmlFor="description"
              >
                {t('description')}*
              </label>
              <TextInput
                type="text"
                className="w-full h-12"
                value={formData.description}
                placeholder={t('descPlaceholder')}
                onChange={(e) =>
                  handleInputChange('description', e.target.value)
                }
              />
              {errors.description && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.description}
                </p>
              )}
            </div>
          </div>

          {/* COHIS Connection Form */}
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
      )}
    </Drawer>
  );
};
