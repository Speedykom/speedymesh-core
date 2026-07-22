import { useState } from 'react';
import {
  Button,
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
import { ChevronLeft, Info } from 'lucide-react';
import { useCohisIntegration } from '@/hooks/useCohisIntegration';
import { CohisConnectionForm } from '@/components/cohis/CohisConnectionForm';
import { branding } from '@/common/config/branding';

interface AddPipelineProps {
  hideModal: () => void;
  goBack?: () => void;
  template: Template;
  refetch: () => void;
}

export const AddPipeline = ({
  hideModal,
  goBack,
  template,
  refetch,
}: AddPipelineProps) => {
  const [selectedTabIndex, setSelectedTabIndex] = useState(0);
  const [getRessources, { isLoading: resourcesIsLoading }] =
    useLazyGetRessourcesQuery();
  const { reset, handleSubmit } = useForm({ mode: 'onChange' });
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
  }>({ organisationUnitLevels: [], dataElements: [] });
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

  const [cohisConfig, setCohisConfig] = useState({ token: '', baseUrl: '' });
  const [selectedCohisDatasets, setSelectedCohisDatasets] = useState<string[]>(
    []
  );

  let condition = false;
  let isCohis = false;
  if (template) {
    condition =
      false;
    // COHIS handling is gated behind a deployment feature flag; when disabled,
    // every COHIS-specific branch below stays inert.
    isCohis =
      branding.features.cohis &&
      template.name.toLowerCase().includes('cohis');
  }

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: value ? '' : prev[key] }));
    if (key === 'userName' || key === 'password' || key === 'urlName') {
      setConnexionErrors((prev) => ({
        ...prev,
        [key]: value ? '' : prev[key],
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
      return CryptoJS.AES.encrypt(password, key, {
        iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7,
      }).toString();
    } catch {
      toast.error('Error encrypting password', { position: 'top-right' });
      return;
    }
  };

  const validateConnexion = () => {
    let valid = true;
    const newErrors = { userName: '', password: '', urlName: '' };
    if (!formData.urlName) {
      newErrors.urlName = t('pipeline.add.connection.urlRequiredConnection');
      valid = false;
    }
    if (!formData.userName) {
      newErrors.userName = t(
        'pipeline.add.connection.userNameRequiredConnection'
      );
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.userName)) {
      newErrors.userName = t('pipeline.validation.invalidUserName');
      valid = false;
    }
    if (!formData.password) {
      newErrors.password = t(
        'pipeline.add.connection.passwordRequiredConnection'
      );
      valid = false;
    } else if (!permittedCharactersRegex.test(formData.password)) {
      newErrors.password = t('pipeline.validation.InvalidPassword');
      valid = false;
    }
    setConnexionErrors(newErrors);
    return valid;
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
    if (condition && selectedTabIndex === 1) {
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
    if (!validateConnexion()) return;
    try {
      const encryptedPassword = encryptPassword(formData.password);
      const [responseOrgUnits, responseDataElements] = await Promise.all([
        getRessources({
          resource: 'organisationUnitLevels',
          base_url: formData.urlName,
          username: formData.userName,
          password: encryptedPassword,
        }).unwrap(),
        getRessources({
          resource: 'dataElements',
          base_url: formData.urlName,
          username: formData.userName,
          password: encryptedPassword,
        }).unwrap(),
      ]);
      if (responseOrgUnits && responseDataElements) {
        toast.success('Connexion established', { position: 'top-right' });
        setAllResourcesData({
          organisationUnitLevels: responseOrgUnits.organisationUnitLevels,
          dataElements: responseDataElements.dataElements,
        });
        setDisabledFields(false);
        setConnexionErrors({ userName: '', password: '', urlName: '' });
      }
    } catch {
      toast.error('Connexion failed', { position: 'top-right' });
      setDisabledFields(true);
    }
  };

  const onFinish = () => {
    if (!validateForm()) return;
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
          res.error.message?.startsWith('A pipeline with the name') &&
          res.error.message?.endsWith('already exists.')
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
    setConnexionErrors({ userName: '', password: '', urlName: '' });
    setDisabledFields(true);
    setSelectedTabIndex(0);
    if (isCohis) {
      setCohisConfig({ token: '', baseUrl: '' });
      setSelectedCohisDatasets([]);
      resetCohisConnection();
    }
    reset();
    hideModal();
  };

  const inputClass =
    'w-full h-[42px] px-3 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors';
  const labelClass = 'block text-[13px] font-medium text-[#374151] mb-1.5';
  const errorClass = 'text-red-500 text-[12px] mt-1';

  const selectedTemplateBox = (
    <div className="bg-[#f0fdfb] border border-[#bbecdd] rounded-[10px] p-4">
      <p className="text-[12px] text-[#6b7280] mb-1">
        {t('dataPipelines.selectedTemplate')}
      </p>
      <p className="text-[15px] font-medium text-[#1f2937]">{template?.name}</p>
    </div>
  );

  const nameField = (
    <div>
      <label className={labelClass}>
        {t('pipeline.add.name')} <span className="text-red-500">*</span>
      </label>
      <input
        data-testid="pipeline-name-input"
        type="text"
        className={inputClass}
        value={formData.name}
        placeholder={t('pipeline.add.enterName')}
        onChange={(e) => handleInputChange('name', e.target.value)}
      />
      {errors.name && <p className={errorClass}>{errors.name}</p>}
    </div>
  );

  const descriptionField = (
    <div>
      <label className={labelClass}>
        {t('pipeline.add.description')} <span className="text-red-500">*</span>
      </label>
      <textarea
        data-testid="pipeline-description-input"
        className="w-full min-h-[100px] px-3 py-2.5 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors resize-none"
        value={formData.description}
        placeholder={t('pipeline.add.descPlaceholder')}
        onChange={(e) => handleInputChange('description', e.target.value)}
      />
      {errors.description && <p className={errorClass}>{errors.description}</p>}
    </div>
  );

  return (
    /* Keep this stable element identifier. */
    <div className="flex flex-col gap-4" data-testid="pipeline-form">
      {/* Header */}
      <div className="flex flex-col gap-1 pb-4 border-b border-[#e5e7eb]">
        <h2 className="text-[20px] font-semibold text-[#1f2937] leading-7">
          {t('pipeline.actions.addPipeline')}
        </h2>
      </div>

      {/* Note bar */}
      <div className="flex items-center gap-2 px-4 py-2.5 bg-[#dcfce7] border border-[#bbf7d0] rounded-[10px]">
        <Info className="w-4 h-4 text-[#166534] shrink-0" />
        <p className="text-[13px] text-[#166534] leading-5">
          {t('dataPipelines.pipelineNameNote')}
        </p>
      </div>

      {/* Back link */}
      {goBack && (
        <button
          onClick={goBack}
          className="flex items-center gap-1 text-[13px] text-[#56a09a] hover:text-[#4a908a] transition-colors w-fit"
        >
          <ChevronLeft className="w-4 h-4" />
          {t('dataPipelines.backToTemplates')}
        </button>
      )}

      {/* Simple form */}
      {!condition && !isCohis && (
        <div className="flex flex-col gap-4">
          {selectedTemplateBox}
          {nameField}
          {descriptionField}
        </div>
      )}

      {/* DHIS2 tabbed form */}
      {condition && (
        <div className="flex flex-col gap-4">
          {selectedTemplateBox}
          <TabGroup
            index={selectedTabIndex}
            onIndexChange={setSelectedTabIndex}
          >
            <TabList className="flex border border-gray-200 rounded-lg p-1 bg-gray-50">
              <Tab className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none rounded-md transition-colors duration-200 data-[selected]:bg-white data-[selected]:text-primary data-[selected]:shadow-sm">
                {t('pipeline.simplePipeline')}
              </Tab>
              <Tab className="flex-1 flex items-center justify-center px-3 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 focus:outline-none rounded-md transition-colors duration-200 data-[selected]:bg-white data-[selected]:text-primary data-[selected]:shadow-sm">
                {t('pipeline.advancedPipeline')}
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel>
                <div className="flex flex-col gap-4 pt-2">
                  {nameField}
                  {descriptionField}
                </div>
              </TabPanel>
              <TabPanel>
                <div
                  className="flex flex-col gap-4 pt-2 overflow-y-auto"
                  style={{ maxHeight: '360px' }}
                >
                  {nameField}
                  {descriptionField}

                  <div>
                    <label className={labelClass}>
                      {t('pipeline.add.urlName')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {/* Keep this stable element identifier. */}
                    <input
                      data-testid="pipeline-url-input"
                      type="text"
                      className={inputClass}
                      value={formData.urlName}
                      placeholder={t('pipeline.add.enterURL')}
                      onChange={(e) =>
                        handleInputChange('urlName', e.target.value)
                      }
                    />
                    {(errors.urlName || connexionErrors.urlName) && (
                      <p className={errorClass}>
                        {errors.urlName || connexionErrors.urlName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      {t('user.username')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      className={inputClass}
                      value={formData.userName}
                      placeholder={t('user.enterUserName')}
                      onChange={(e) =>
                        handleInputChange('userName', e.target.value)
                      }
                    />
                    {(errors.userName || connexionErrors.userName) && (
                      <p className={errorClass}>
                        {errors.userName || connexionErrors.userName}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      {t('user.password')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="password"
                      className={inputClass}
                      value={formData.password}
                      placeholder={t('user.enterPassword')}
                      onChange={(e) =>
                        handleInputChange('password', e.target.value)
                      }
                    />
                    {(errors.password || connexionErrors.password) && (
                      <p className={errorClass}>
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
                    <label className={labelClass}>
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
                      <p className={errorClass}>{errors.orgUnitLevel}</p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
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
                      <p className={errorClass}>{errors.period}</p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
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
                      <p className={errorClass}>{errors.dataElements}</p>
                    )}
                  </div>
                </div>
              </TabPanel>
            </TabPanels>
          </TabGroup>
        </div>
      )}

      {/* COHIS form */}
      {isCohis && (
        <div
          className="flex flex-col gap-4 overflow-y-auto"
          style={{ maxHeight: '380px' }}
        >
          {selectedTemplateBox}
          {nameField}
          <div>
            <label className={labelClass}>
              {t('pipeline.add.description')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <textarea
              data-testid="pipeline-description-input"
              className="w-full min-h-[100px] px-3 py-2.5 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors resize-none"
              value={formData.description}
              placeholder={t('pipeline.add.descPlaceholder')}
              onChange={(e) => handleInputChange('description', e.target.value)}
            />
            {errors.description && (
              <p className={errorClass}>{errors.description}</p>
            )}
          </div>
          <div className="border-t border-gray-200 pt-4">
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

      {/* Footer */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#e5e7eb]">
        {/* Keep this stable element identifier. */}
        <button
          data-testid="cancel-button"
          type="button"
          onClick={cancel}
          className="h-[38px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#6b7280] hover:bg-gray-50 hover:text-[#1f2937] transition-colors"
        >
          {t('buttons.cancel')}
        </button>
        {/* Keep this stable element identifier. */}
        <button
          data-testid="submit-button"
          disabled={
            isLoading ||
            (isCohis && (!cohisConnected || selectedCohisDatasets.length === 0))
          }
          onClick={handleSubmit(onFinish)}
          className="h-[38px] px-5 rounded-[10px] bg-[#56a09a] text-[14px] text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#4a908a]"
        >
          {t('buttons.submit')}
        </button>
      </div>
    </div>
  );
};
