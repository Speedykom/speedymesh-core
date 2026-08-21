import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';
import {
  Button,
  Select,
  SelectItem,
  MultiSelect,
  MultiSelectItem,
} from '@tremor/react';
import {
  Search,
  FilePlus,
  BarChart3,
  FileText,
  Table2,
  Heart,
  Globe,
  Database,
  LayoutGrid,
  Shield,
  AlignJustify,
  Code2,
  Building2,
  Workflow,
  Info,
  Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import {
  useCreatePipelineMutation,
  useGetAllTemplatesQuery,
  useGetRessourcesMutation,
} from '../pipeline';
import { useCohisIntegration } from '@/hooks/useCohisIntegration';
import { CohisConnectionForm } from '@/components/cohis/CohisConnectionForm';
import { branding } from '@/common/config/branding';
import Tabs from '@/common/components/ui/Tabs';
import { periods } from '@/common/utils/dhis2';
import type { Template, Period, Unit } from '../interface';

type TemplateConfig = {
  Icon: LucideIcon;
  bg: string;
  color: string;
  description: string;
};

const getTemplateConfig = (name: string): TemplateConfig => {
  const lower = name.toLowerCase();
  if (lower.includes('blank'))
    return {
      Icon: FilePlus,
      bg: '#f3f4f6',
      color: '#6b7280',
      description: 'Start from scratch',
    };
  if (lower.includes('dhis2'))
    return {
      Icon: BarChart3,
      bg: '#fff7ed',
      color: '#f97316',
      description: 'DHIS2 data integration',
    };
  if (lower.includes('csv'))
    return {
      Icon: FileText,
      bg: '#eff6ff',
      color: '#3b82f6',
      description: 'Import from CSV file',
    };
  if (lower.includes('excel'))
    return {
      Icon: Table2,
      bg: '#f0fdf4',
      color: '#22c55e',
      description: 'Excel spreadsheet',
    };
  if (lower.includes('fhir'))
    return {
      Icon: Heart,
      bg: '#fdf4ff',
      color: '#a855f7',
      description: 'FHIR health data',
    };
  if (lower.includes('json'))
    return {
      Icon: Code2,
      bg: '#f5f3ff',
      color: '#8b5cf6',
      description: 'JSON data format',
    };
  if (lower.includes('api'))
    return {
      Icon: Globe,
      bg: '#ecfdf5',
      color: '#10b981',
      description: 'REST API endpoint',
    };
  if (lower.includes('postgresql') || lower.includes('postgres'))
    return {
      Icon: Database,
      bg: '#f0f9ff',
      color: '#0ea5e9',
      description: 'PostgreSQL database',
    };
  if (lower.includes('sheet'))
    return {
      Icon: LayoutGrid,
      bg: '#f0fdf4',
      color: '#22c55e',
      description: 'Import from Google Sheets',
    };
  if (lower.includes('sormas'))
    return {
      Icon: Shield,
      bg: '#fff1f2',
      color: '#f43f5e',
      description: 'SORMAS disease data',
    };
  if (lower.includes('parquet'))
    return {
      Icon: AlignJustify,
      bg: '#fffbeb',
      color: '#f59e0b',
      description: 'Parquet file format',
    };
  if (lower.includes('xml'))
    return {
      Icon: Code2,
      bg: '#eff6ff',
      color: '#3b82f6',
      description: 'XML data format',
    };
  if (lower.includes('cohis'))
    return {
      Icon: Building2,
      bg: '#fff1f2',
      color: '#f43f5e',
      description: 'COHIS integration',
    };
  return {
    Icon: Workflow,
    bg: '#eff6ff',
    color: '#3b82f6',
    description: 'Custom pipeline',
  };
};

interface CreatePipelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  refetch: () => void;
  onSuccess?: () => void;
}

const initialFormState = {
  name: '',
  description: '',
  urlName: '',
  userName: '',
  password: '',
  orgUnitLevel: '',
  period: '',
  dataElements: [] as string[],
};

const initialErrors = {
  name: '',
  description: '',
  urlName: '',
  userName: '',
  password: '',
  orgUnitLevel: '',
  period: '',
  dataElements: '',
};

export const CreatePipelineModal = ({
  isOpen,
  onClose,
  refetch,
  onSuccess,
}: CreatePipelineModalProps) => {
  const { t } = useTranslation();

  // Step 0: template selection
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<
    Template | undefined
  >();
  const { data: templates } = useGetAllTemplatesQuery(searchQuery);

  // Step 1: pipeline form
  const { reset, handleSubmit } = useForm({ mode: 'onChange' });
  const [formData, setFormData] = useState(initialFormState);
  const [errors, setErrors] = useState(initialErrors);
  const [connexionErrors, setConnexionErrors] = useState({
    userName: '',
    password: '',
    urlName: '',
  });
  const [disabledFields, setDisabledFields] = useState(true);
  const [selectedTabIndex, setSelectedTabIndex] = useState('0');
  const [allResourcesData, setAllResourcesData] = useState<{
    organisationUnitLevels: Unit[];
    dataElements: Unit[];
  }>({ organisationUnitLevels: [], dataElements: [] });
  const [getRessources, { isLoading: resourcesIsLoading }] =
    useGetRessourcesMutation();
  const [addPipeline, { isLoading }] = useCreatePipelineMutation();

  // COHIS
  const {
    isConnecting: cohisConnecting,
    isConnected: cohisConnected,
    datasets: cohisDatasets,
    validationErrors: cohisValidationErrors,
    testConnection: testCohisConnection,
    reset: resetCohisConnection,
  } = useCohisIntegration();
  const [cohisConfig, setCohisConfig] = useState({ token: '' });
  const [selectedCohisDatasets, setSelectedCohisDatasets] = useState<string[]>(
    []
  );

  // Stepper
  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));

  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  const isDHIS2 =
    false;
  const isCohis =
    branding.features.cohis &&
    (selectedTemplate?.name?.toLowerCase().includes('cohis') ?? false);

  const STEPS: EntityModalStep[] = [
    {
      label: t('dataPipelines.addDataBtn'),
      icon: Workflow,
      title: t('dataPipelines.addDataBtn'),
      subtitle: t('dataPipelines.addPipelineNote'),
    },
    {
      label: t('pipeline.actions.addPipeline'),
      icon: Settings,
      title: t('pipeline.actions.addPipeline'),
      subtitle: t('dataPipelines.pipelineNameNote'),
    },
  ];

  const isStepValid = (step: number) => {
    if (step === 0) return !!selectedTemplate;
    return true;
  };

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

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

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
    const newErrors: typeof errors = { ...initialErrors };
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
    if (isDHIS2 && selectedTabIndex === '1') {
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
      const [responseOrgUnits, responseDataElements] = await Promise.all([
        getRessources({
          resource: 'organisationUnitLevels',
          base_url: formData.urlName,
          username: formData.userName,
          password: formData.password,
        }).unwrap(),
        getRessources({
          resource: 'dataElements',
          base_url: formData.urlName,
          username: formData.userName,
          password: formData.password,
        }).unwrap(),
      ]);
      if (responseOrgUnits && responseDataElements) {
        toast.success(t('pipeline.add.pipelineCreatedSuccessfully'), {
          position: 'top-right',
        });
        setAllResourcesData({
          organisationUnitLevels: responseOrgUnits.organisationUnitLevels,
          dataElements: responseDataElements.dataElements,
        });
        setDisabledFields(false);
        setConnexionErrors({ userName: '', password: '', urlName: '' });
      }
    } catch {
      toast.error(t('pipeline.toast.pipelineSaveError'), {
        position: 'top-right',
      });
      setDisabledFields(true);
    }
  };

  const resetAll = () => {
    setSearchQuery('');
    setSelectedTemplate(undefined);
    setFormData(initialFormState);
    setErrors(initialErrors);
    setConnexionErrors({ userName: '', password: '', urlName: '' });
    setDisabledFields(true);
    setSelectedTabIndex('0');
    setCohisConfig({ token: '' });
    setSelectedCohisDatasets([]);
    resetCohisConnection();
    reset();
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const onFinish = () => {
    if (!validateForm()) return;
    const payload: any = {
      name: formData.name,
      description: formData.description,
      template: selectedTemplate!.name,
    };
    if (isDHIS2) {
      Object.assign(payload, {
        urlName: formData.urlName,
        userName: formData.userName,
        password: formData.password,
        orgUnitLevel: formData.orgUnitLevel,
        period: formData.period,
        dataElements: formData.dataElements,
      });
    } else if (isCohis) {
      Object.assign(payload, {
        cohisToken: cohisConfig.token,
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
          toast.error(t('pipeline.validation.pipelineAlreadyExists'), {
            position: 'top-right',
          });
        } else {
          toast.error(
            res.error.message || t('addTeamSidebar.errors.unexpectedError'),
            {
              position: 'top-right',
            }
          );
        }
        return;
      }
      handleClose();
      refetch();
      onSuccess?.();
    });
  };

  const templateList = (templates?.data || []).filter(
    (tmpl) =>
      branding.features.cohis || !tmpl.name.toLowerCase().includes('cohis')
  );

  const inputClass =
    'w-full h-[38px] px-3 bg-white border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors';
  const labelClass = 'block text-[13px] font-medium text-[#0B0B0B] mb-1.5';
  const errorClass = 'text-red-500 text-[12px] mt-1';

  const selectedTemplateBox = selectedTemplate && (
    <div className="bg-primary/5 border border-primary/20 rounded-[8px] p-4">
      <p className="text-[12px] text-[#717171] mb-1">
        {t('dataPipelines.selectedTemplate')}
      </p>
      <p className="text-[13px] font-medium text-[#0B0B0B]">
        {selectedTemplate.name}
      </p>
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
        className="w-full min-h-[100px] px-3 py-2 bg-white border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-none"
        value={formData.description}
        placeholder={t('pipeline.add.descPlaceholder')}
        onChange={(e) => handleInputChange('description', e.target.value)}
      />
      {errors.description && <p className={errorClass}>{errors.description}</p>}
    </div>
  );

  return (
    <EntityModal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('pipeline.actions.createPipeline')}
      steps={STEPS}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={setCurrentStep}
      onPrevious={() => setCurrentStep((p) => Math.max(0, p - 1))}
      onNext={() => setCurrentStep((p) => Math.min(STEPS.length - 1, p + 1))}
      onSubmit={() => handleSubmit(onFinish)()}
      nextLabel={t('dataProduct.add.nextButton')}
      submitLabel={t('pipeline.actions.createPipeline')}
      cancelLabel={t('buttons.cancel')}
      isSubmitDisabled={
        isCohis && (!cohisConnected || selectedCohisDatasets.length === 0)
      }
      isSubmitting={isLoading}
      closeTestId="pipeline-close"
      nextTestId="continue-button"
      cancelTestId="cancel-button"
      submitTestId="submit-button"
    >
      {/* ── Step 0: Template selection ── */}
      {currentStep === 0 && (
        <div
          data-testid="template-selection-modal"
          className="flex flex-col gap-4"
        >
          {/* Note bar */}
          <div className="flex items-center gap-2 px-4 py-2.5 bg-primary/5 border border-primary/20 rounded-[8px]">
            <Info className="w-4 h-4 text-primary shrink-0" />
            <p className="text-[13px] text-primary leading-5">
              {t('dataPipelines.addPipelineNote')}
            </p>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-[#0B0B0B]/30 pointer-events-none" />
            <input
              type="text"
              placeholder={t('dataPipelines.searchForTemplate')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-[38px] pl-10 pr-4 bg-white border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
            />
          </div>

          {/* Template grid */}
          <div
            className="grid grid-cols-2 gap-3 overflow-y-auto"
            style={{ maxHeight: '340px' }}
            data-testid="template-grid"
          >
            {templateList.length === 0 && (
              <div className="col-span-2 flex flex-col items-center justify-center py-10 text-[#717171]">
                <Workflow className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-[13px]">
                  {t('dataPipelines.searchForTemplate')}
                </p>
              </div>
            )}
            {templateList.map((tmpl, index) => {
              const { Icon, bg, color, description } = getTemplateConfig(
                tmpl.name
              );
              const isSelected = selectedTemplate?.name === tmpl.name;
              return (
                <button
                  key={index}
                  data-testid="template-card"
                  onClick={() => setSelectedTemplate(tmpl)}
                  className={`flex flex-col items-center gap-3 p-5 rounded-[8px] border transition-all cursor-pointer ${
                    isSelected
                      ? 'border-primary bg-primary/10 shadow-sm'
                      : 'border-[#EBE6E8] bg-white hover:border-primary/50 hover:bg-gray-50'
                  }`}
                >
                  <div
                    className="w-14 h-14 rounded-[12px] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: isSelected ? '#dcfce7' : bg }}
                  >
                    <Icon
                      className="w-7 h-7"
                      style={{
                        color: isSelected ? 'rgb(var(--color-primary))' : color,
                      }}
                    />
                  </div>
                  <div className="flex flex-col items-center gap-1 w-full">
                    <p className="text-[13px] font-semibold text-[#0B0B0B] text-center leading-4 break-all line-clamp-2">
                      {tmpl.name}
                    </p>
                    <p className="text-[12px] text-[#717171] text-center leading-4">
                      {description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Step 1: Pipeline form ── */}
      {currentStep === 1 && (
        <div data-testid="pipeline-form" className="flex flex-col gap-4">
          {/* Note bar */}
          <div className="flex items-center gap-2 px-4 py-2.5 bg-primary/5 border border-primary/20 rounded-[8px]">
            <Info className="w-4 h-4 text-primary shrink-0" />
            <p className="text-[13px] text-primary leading-5">
              {t('dataPipelines.pipelineNameNote')}
            </p>
          </div>

          {/* Simple form */}
          {!isDHIS2 && !isCohis && (
            <div className="flex flex-col gap-4">
              {selectedTemplateBox}
              {nameField}
              {descriptionField}
            </div>
          )}

          {/* DHIS2 tabbed form */}
          {isDHIS2 && (
            <div className="flex flex-col gap-4">
              {selectedTemplateBox}
              <Tabs
                tabs={[
                  { key: '0', label: t('pipeline.simplePipeline') },
                  { key: '1', label: t('pipeline.advancedPipeline') },
                ]}
                activeKey={selectedTabIndex}
                onChange={setSelectedTabIndex}
                className="mb-0"
              />
              {selectedTabIndex === '0' && (
                <div className="flex flex-col gap-4 pt-2">
                  {nameField}
                  {descriptionField}
                </div>
              )}
              {selectedTabIndex === '1' && (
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
                      {allResourcesData.organisationUnitLevels.map(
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
                      {allResourcesData.dataElements.map((unit: Unit) => (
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
              )}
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
                  className="w-full min-h-[100px] px-3 py-2 bg-white border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-none"
                  value={formData.description}
                  placeholder={t('pipeline.add.descPlaceholder')}
                  onChange={(e) =>
                    handleInputChange('description', e.target.value)
                  }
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
        </div>
      )}
    </EntityModal>
  );
};
