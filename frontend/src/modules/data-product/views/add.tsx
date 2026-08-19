import React, { useState, useEffect, useRef } from 'react';
import ReactDom from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { TextInput, DatePicker, Select, SelectItem } from '@tremor/react';
import {
  ChevronRight,
  ChevronLeft,
  Clock,
  Lock,
  Globe,
  Shield,
  FileText,
  Plus,
  Check,
  Search,
  Zap,
  X,
  ClipboardList,
  Loader2,
  Tag as TagIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  dataProductApi,
  useCheckDataProductNameQuery,
  useCreateDataProductMutation,
  useGetTagsQuery,
  useCreateTagMutation,
  useListDomainsQuery,
} from '../data-product';
import { useCreateProcessMutation } from '@modules/process/process';
import type {
  DataProductCreateUpdateRequest,
  Description,
  Domain,
  Team,
} from '../interface';
import { toast } from 'react-toastify';
import { useDispatch } from 'react-redux';
import { useDebounce } from 'use-debounce';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { useGetCurrentUserTeamsQuery, userApi } from '@modules/user/user';
import { useListDataContractsQuery } from '@/modules/data-contract/data-contract';
import type { DataContract } from '@/modules/data-contract/interface';
import { InlineLoader } from '@/common/components/ui/PageLoader';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onCreationSuccess?: () => void;
}

type Tag = { id: string; name: string };

const STEP_LABELS = [
  'Basic Info',
  'Schedule',
  'Pipeline',
  'Access & Org',
  'Contract',
  'Review',
] as const;

const STEP_META = [
  {
    icon: FileText,
    title: 'Basic Information',
    subtitle: 'Give your data product a clear name and description.',
  },
  {
    icon: Clock,
    title: 'Schedule Configuration',
    subtitle: 'Set when this data product should be generated and updated.',
  },
  {
    icon: Zap,
    title: 'Data Pipeline',
    subtitle: 'Select which data pipeline feeds this product.',
  },
  {
    icon: Lock,
    title: 'Access & Organization',
    subtitle:
      'Define who can access this product and which domain it belongs to.',
  },
  {
    icon: Search,
    title: 'Data Contract',
    subtitle:
      'Link this product to a data contract that defines its structure and quality standards.',
  },
  {
    icon: ClipboardList,
    title: 'Review & Create',
    subtitle: 'Review your configuration before creating the data product.',
  },
];

const TOTAL_STEPS = STEP_LABELS.length;

const AddDataProduct: React.FC<AddDataProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
  onCreationSuccess,
}) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();

  // Data queries
  const { data: tagsData, isLoading: isTagsLoading } = useGetTagsQuery();
  const tags = tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : [];
  const {
    data: domains,
    isLoading: isDomainsLoading,
    error: domainsError,
  } = useListDomainsQuery();
  const {
    data: teamsList,
    isLoading: isTeamsLoading,
    isFetching: isTeamsFetching,
    error: teamsError,
    refetch: refetchTeams,
  } = useGetCurrentUserTeamsQuery(undefined, {
    skip: !isOpen,
    refetchOnMountOrArgChange: true,
  });
  const isTeamsBusy = isTeamsLoading || isTeamsFetching;

  // Mutations
  const [createTag] = useCreateTagMutation();
  const [createDataProduct] = useCreateDataProductMutation();
  const [createProcess] = useCreateProcessMutation();

  // Tag dialog

  // Step navigation state
  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));

  // Pipeline search state (step 2)
  const [pipelineSearch, setPipelineSearch] = useState('');

  // Contract search state (step 4)
  const [contractSearch, setContractSearch] = useState('');
  const { data: contractsData, isLoading: isContractsLoading } =
    useListDataContractsQuery({
      searchName: contractSearch,
      active: true,
    });
  const [selectedContractId, setSelectedContractId] = useState<string>('');
  const [selectedContractName, setSelectedContractName] = useState<string>('');

  // Form state
  const initialState = {
    name: '',
    description: { purpose: '', limitations: '', usage: '' } as Description,
    data_pipeline: '',
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
    access_type: '',
    teamData: { id: '', name: '' } as Team,
    organization: '',
    domain: '',
    tags: [] as string[],
    enable_preview: false,
  };
  const [formData, setFormData] = useState(initialState);

  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;
  const [nameError, setNameError] = useState('');
  const [debouncedName] = useDebounce(formData.name, 400);

  const { data: nameCheck, isFetching: isCheckingName } =
    useCheckDataProductNameQuery(debouncedName, {
      skip: !debouncedName || !permittedCharactersRegex.test(debouncedName),
    });

  // Tag combobox state
  const [tagSearch, setTagSearch] = useState('');
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false);
  const [isCreatingTag, setIsCreatingTag] = useState(false);
  const tagDropdownRef = useRef<HTMLDivElement>(null);

  // Track visited steps
  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  useEffect(() => {
    if (!formData.name) {
      setNameError('');
      return;
    }
    if (!permittedCharactersRegex.test(formData.name)) {
      setNameError(t('errors.invalidDataProductName'));
      return;
    }
    if (nameCheck) {
      if (!nameCheck.valid) setNameError(t('errors.invalidDataProductName'));
      else if (nameCheck.exists) setNameError(t('errors.nameExists'));
      else setNameError('');
    }
  }, [nameCheck, formData.name, t]);

  // Close tag dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        tagDropdownRef.current &&
        !tagDropdownRef.current.contains(e.target as Node)
      ) {
        setTagDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Auto-select the caller's own team — a standard_user/team_admin only ever
  // has one, so there's no team picker UI, just this silent resolution.
  // SPEED-821: never leave a stale team selected across opens, and never let
  // a failed/empty lookup fall through to submitting an empty team — clear
  // it instead so isStepValid()/handleSubmit block until it resolves.
  useEffect(() => {
    if (!isOpen || isTeamsBusy) return;
    const team = teamsError ? undefined : teamsList?.teams?.[0];
    if (!team) {
      if (!formData.teamData.id && !formData.organization) return;
      setFormData((prev) => ({
        ...prev,
        teamData: { id: '', name: '', members: [] },
        organization: '',
      }));
      return;
    }
    if (formData.teamData.id === team.id) return;
    setFormData((prev) => ({
      ...prev,
      teamData: { id: team.id, name: team.name, members: [] },
      organization: team.organization || '',
    }));
  }, [
    isOpen,
    isTeamsBusy,
    teamsError,
    teamsList,
    formData.teamData.id,
    formData.organization,
  ]);

  const handleReset = () => {
    setFormData(initialState);
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setSelectedContractId('');
    setSelectedContractName('');
    setContractSearch('');
    setPipelineSearch('');
    setTagSearch('');
    setTagDropdownOpen(false);
    setNameError('');
  };

  const handleOnClose = () => {
    handleReset();
    onClose();
  };

  const handleInputChange = (key: keyof typeof formData, value: any) => {
    if (key === 'teamData') {
      const selectedTeam = teamsList?.teams?.find(
        (team) => team.id === value.id
      );
      setFormData((prev) => ({
        ...prev,
        teamData: value,
        organization: selectedTeam?.organization || '',
      }));
    } else if (key === 'description') {
      setFormData((prev) => ({
        ...prev,
        description: { ...prev.description, ...value },
      }));
    } else {
      setFormData((prev) => ({ ...prev, [key]: value }));
    }
  };

  const handleTagSelect = (id: string) => {
    if (!formData.tags.includes(id)) {
      handleInputChange('tags', [...formData.tags, id]);
    }
    setTagSearch('');
    setTagDropdownOpen(false);
  };

  const handleTagRemove = (id: string) => {
    handleInputChange(
      'tags',
      formData.tags.filter((t) => t !== id)
    );
  };

  const handleTagCreate = async () => {
    const name = tagSearch.trim();
    if (!name) return;
    setIsCreatingTag(true);
    try {
      const newTag = await createTag({ name }).unwrap();
      if (newTag) {
        handleInputChange('tags', [...formData.tags, newTag.id]);
      }
      setTagSearch('');
      setTagDropdownOpen(false);
    } catch {
      toast.error(t('tagDialog.failedToCreate'));
    } finally {
      setIsCreatingTag(false);
    }
  };

  // Per-step validation
  const isStepValid = (step: number): boolean => {
    switch (step) {
      case 0:
        return (
          !!formData.name &&
          permittedCharactersRegex.test(formData.name) &&
          !nameError &&
          !isCheckingName &&
          !!(
            formData.description.purpose ||
            formData.description.limitations ||
            formData.description.usage
          )
        );
      case 1:
        return !!formData.scheduleDate && !!formData.scheduleInterval;
      case 2:
        return !!formData.data_pipeline;
      case 3:
        return (
          !!formData.access_type &&
          !!formData.domain &&
          formData.tags.length > 0 &&
          !!formData.teamData.id &&
          !isTeamsBusy &&
          !teamsError
        );
      case 4:
        return !!selectedContractId;
      case 5:
        return true;
      default:
        return false;
    }
  };

  const isLastStep = currentStep === TOTAL_STEPS - 1;

  const prevStep = () => setCurrentStep((prev) => Math.max(0, prev - 1));
  const nextStep = () =>
    setCurrentStep((prev) => Math.min(TOTAL_STEPS - 1, prev + 1));

  const handleSubmit = async () => {
    if (
      !permittedCharactersRegex.test(formData.name) ||
      (nameCheck && !nameCheck.valid)
    ) {
      toast.error(t('errors.invalidDataProductName'));
      return;
    }
    if (nameCheck?.exists) {
      toast.error(t('errors.nameExists'));
      return;
    }
    // SPEED-821: never submit while the team lookup is unresolved — the
    // server re-verifies this anyway, but failing loudly here is what turns
    // a mysterious "Team is required" into an actionable error.
    if (teamsError) {
      toast.error(t('dataProduct.add.failedToLoadTeams'));
      return;
    }
    if (isTeamsBusy || !formData.teamData.id) {
      toast.error(t('errors.teamRequired'));
      return;
    }

    try {
      const teamPayload: Team = {
        id: formData.teamData.id,
        name: formData.teamData.name,
        members: [],
      };
      const newDataProduct: DataProductCreateUpdateRequest = {
        name: formData.name,
        description: formData.description,
        input_ports: [{ source: 'Operational System A' }],
        scheduleDate: formData.scheduleDate,
        scheduleInterval: formData.scheduleInterval,
        tags: formData.tags,
        consumers: 'healthcare_providers',
        data_pipeline: formData.data_pipeline,
        organization: formData.organization,
        team: teamPayload,
        domain: formData.domain,
        access_type: formData.access_type,
        output_ports: [{ dataContractId: selectedContractId }],
        enable_preview: formData.enable_preview,
      };

      await createDataProduct(newDataProduct).unwrap();

      try {
        await createProcess({
          name: formData.name,
          id: formData.name,
          pipeline: formData.data_pipeline,
          schedule_interval: formData.scheduleInterval,
          description: formData.description,
          date:
            formData.scheduleDate?.toISOString().split('T')[0] ??
            new Date().toISOString().split('T')[0],
        }).unwrap();
      } catch (procErr: any) {
        toast.error(
          procErr?.data?.message ||
            procErr?.data?.detail ||
            procErr?.message ||
            t('addLightweightProduct.errors.processError'),
          { position: 'top-right', autoClose: 5000 }
        );
        return;
      }

      toast.success(t('dataProduct.add.success'), {
        position: 'top-right',
        autoClose: 5000,
      });
      if (onCreationSuccess) onCreationSuccess();
      handleOnClose();
      dispatch(dataProductApi.endpoints.listDataProducts.initiate({ page: 1 }));
      (dispatch as any)(
        userApi.endpoints.getUserRoles.initiate(undefined, {
          forceRefetch: true,
        })
      );
    } catch (error: any) {
      if (error.status === 409) {
        setNameError(t('errors.nameExists'));
        toast.error(t('errors.nameExists'));
      } else {
        toast.error(
          error?.data?.message ||
            error?.data?.detail ||
            error?.message ||
            t('dataProduct.add.error'),
          { position: 'top-right', autoClose: 5000 }
        );
      }
    }
  };

  if (!isOpen) return null;

  const domainName = domains?.find(
    (d: Domain) => d.id === formData.domain
  )?.name;
  const tagNames = formData.tags
    .map((id) => tags.find((t: Tag) => t.id === id)?.name)
    .filter(Boolean)
    .join(', ');
  const {
    icon: StepIcon,
    title: stepTitle,
    subtitle: stepSubtitle,
  } = STEP_META[currentStep];

  return ReactDom.createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-black/50 flex items-center justify-center p-4"
      data-testid="dp-add-panel"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2 }}
        className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* ── Modal header ── */}
        <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-gray-200">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">
              {t('createProduct.addDataTitle')}
            </h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {t('createProduct.addDataDesc')}
            </p>
          </div>
          <button
            onClick={handleOnClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
            data-testid="dp-add-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Stepper ── */}
        <div className="px-8 py-5 border-b border-[#EBE6E8]">
          <div className="flex items-start justify-between max-w-3xl mx-auto">
            {STEP_LABELS.map((label, index) => {
              const isActive = index === currentStep;
              const wasVisited = visitedSteps.has(index);
              const isCompleted =
                index < currentStep || (wasVisited && isStepValid(index));
              const isClickable = isCompleted && !isActive;

              return (
                <div key={index} className="flex items-start flex-1">
                  {/* Step node */}
                  <button
                    type="button"
                    disabled={!isClickable}
                    onClick={() => isClickable && setCurrentStep(index)}
                    className="flex flex-col items-center gap-2 group focus:outline-none w-[72px]"
                  >
                    {/* Circle */}
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold border-2 transition-all duration-200 ${
                        isCompleted
                          ? 'bg-primary border-primary text-white shadow-sm'
                          : isActive
                            ? 'bg-white border-primary text-primary shadow-sm'
                            : 'bg-white border-[#EBE6E8] text-[#717171]'
                      } ${isClickable ? 'cursor-pointer group-hover:shadow-md group-hover:scale-105' : 'cursor-default'}`}
                    >
                      {isCompleted && !isActive ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <span className="text-[14px]">{index + 1}</span>
                      )}
                    </div>

                    {/* Label */}
                    <span
                      className={`text-[11px] font-medium text-center leading-tight transition-colors ${
                        isActive
                          ? 'text-primary'
                          : isCompleted
                            ? isClickable
                              ? 'text-[#0B0B0B] group-hover:text-primary'
                              : 'text-[#0B0B0B]'
                            : 'text-[#717171]'
                      }`}
                    >
                      {label}
                    </span>
                  </button>

                  {/* Connector line */}
                  {index < TOTAL_STEPS - 1 && (
                    <div className="flex-1 mx-2 mt-5">
                      <div
                        className={`h-[2px] rounded-full transition-all duration-300 ${
                          index < currentStep ? 'bg-primary' : 'bg-[#EBE6E8]'
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Scrollable content ── */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
            >
              {/* Step context header */}
              <div className="flex items-center gap-3 mb-5 pb-5 border-b border-[#EBE6E8]">
                <div className="w-9 h-9 rounded-[8px] bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <StepIcon className="w-[18px] h-[18px] text-primary" />
                </div>
                <div>
                  <p className="text-[14px] font-semibold text-[#0B0B0B] leading-5">
                    {stepTitle}
                  </p>
                  <p className="text-[12px] text-[#717171] leading-4 mt-0.5">
                    {stepSubtitle}
                  </p>
                </div>
              </div>

              {/* ── Step 0: Basic Information ── */}
              {currentStep === 0 && (
                <div className="space-y-5" data-testid="dp-step-basic">
                  {/* Name */}
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.name')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <TextInput
                      data-testid="dp-name"
                      value={formData.name}
                      placeholder="e.g., Customer Analytics, Sales Dashboard"
                      onChange={(e) => {
                        handleInputChange('name', e.target.value);
                        setNameError('');
                      }}
                      error={!!nameError}
                    />
                    <p className="text-[12px] text-[#717171]">
                      This will be the main title for your data product
                    </p>
                    {nameError && (
                      <p className="text-red-500 text-[12px]">{nameError}</p>
                    )}
                  </div>

                  {/* Description */}
                  <div className="space-y-4 pt-1">
                    <p className="text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.description')}{' '}
                      <span className="text-red-500">*</span>
                    </p>
                    {(
                      [
                        {
                          key: 'purpose' as const,
                          label: t(
                            'dataContract.addDataContract.labels.purpose'
                          ),
                          placeholder: t(
                            'dataProduct.add.descriptionPurposePlaceholder'
                          ),
                        },
                        {
                          key: 'limitations' as const,
                          label: t(
                            'dataContract.addDataContract.labels.limitations'
                          ),
                          placeholder: t(
                            'dataProduct.add.descriptionLimitationsPlaceholder'
                          ),
                        },
                        {
                          key: 'usage' as const,
                          label: t('dataContract.addDataContract.labels.usage'),
                          placeholder: t(
                            'dataProduct.add.descriptionUsagePlaceholder'
                          ),
                        },
                      ] as const
                    ).map((field) => (
                      <div key={field.key}>
                        <label className="block text-[12px] font-medium text-[#717171] mb-1">
                          {field.label}
                        </label>
                        <textarea
                          data-testid={`dp-desc-${field.key}`}
                          value={formData.description[field.key]}
                          onChange={(e) =>
                            handleInputChange('description', {
                              [field.key]: e.target.value,
                            })
                          }
                          placeholder={field.placeholder}
                          rows={3}
                          className="w-full px-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors resize-none bg-white"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Step 1: Schedule Configuration ── */}
              {currentStep === 1 && (
                <div className="space-y-5" data-testid="dp-step-schedule">
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.scheduleDate')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <DatePicker
                      data-testid="dp-schedule-date"
                      minDate={new Date()}
                      value={formData.scheduleDate}
                      onValueChange={(date) =>
                        handleInputChange('scheduleDate', date)
                      }
                      placeholder={t('createProduct.placeholderAddDate')}
                    />
                    <p className="text-[12px] text-[#717171]">
                      When should the first execution occur?
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.scheduleInterval')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <Select
                      data-testid="dp-interval"
                      placeholder="Select how often to run"
                      value={formData.scheduleInterval}
                      onValueChange={(value) =>
                        handleInputChange('scheduleInterval', value)
                      }
                    >
                      <SelectItem value="@once">
                        {t('schedule_intervals.once')}
                      </SelectItem>
                      <SelectItem value="@hourly">
                        {t('schedule_intervals.hourly')}
                      </SelectItem>
                      <SelectItem value="@daily">
                        {t('schedule_intervals.daily')}
                      </SelectItem>
                      <SelectItem value="@weekly">
                        {t('schedule_intervals.weekly')}
                      </SelectItem>
                      <SelectItem value="@monthly">
                        {t('schedule_intervals.monthly')}
                      </SelectItem>
                      <SelectItem value="@yearly">
                        {t('schedule_intervals.yearly')}
                      </SelectItem>
                    </Select>
                    <p className="text-[12px] text-[#717171]">
                      How frequently should this be updated?
                    </p>
                  </div>
                </div>
              )}

              {/* ── Step 2: Data Pipeline ── */}
              {currentStep === 2 && (
                <div className="space-y-5" data-testid="dp-step-pipeline">
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.inputData')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9ca3af] pointer-events-none" />
                      <input
                        data-testid="dp-pipeline-search"
                        type="text"
                        value={pipelineSearch}
                        onChange={(e) => setPipelineSearch(e.target.value)}
                        placeholder="Search pipelines..."
                        className="w-full pl-9 pr-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                      />
                    </div>
                    <p className="text-[12px] text-[#717171]">
                      Choose the data source for this product
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[13px] font-medium text-[#0B0B0B]">
                      Available Pipelines
                    </p>
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {(() => {
                        const available = (pipelineList?.data ?? []).filter(
                          (p) =>
                            p.check_status === 'success' &&
                            p.name
                              .toLowerCase()
                              .includes(pipelineSearch.toLowerCase())
                        );
                        if (!available.length)
                          return (
                            <p className="text-[13px] text-[#717171] py-4 text-center">
                              No pipelines found
                            </p>
                          );
                        return available.map((pipeline) => {
                          const isSelected =
                            formData.data_pipeline === pipeline.name;
                          return (
                            <button
                              data-testid="dp-pipeline-option"
                              data-pipeline-name={pipeline.name}
                              key={pipeline.name}
                              type="button"
                              onClick={() =>
                                handleInputChange(
                                  'data_pipeline',
                                  pipeline.name
                                )
                              }
                              className={`w-full text-left px-4 py-3 rounded-[8px] border transition-all ${
                                isSelected
                                  ? 'border-primary bg-primary/5'
                                  : 'border-[#EBE6E8] hover:border-gray-300 hover:bg-gray-50'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p
                                    className={`text-[13px] font-medium ${isSelected ? 'text-primary' : 'text-[#0B0B0B]'}`}
                                  >
                                    {pipeline.name}
                                  </p>
                                  <p className="text-[12px] text-[#717171] mt-0.5">
                                    Status:{' '}
                                    <span className="text-primary font-medium">
                                      Available
                                    </span>
                                  </p>
                                </div>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-primary flex-shrink-0" />
                                )}
                              </div>
                            </button>
                          );
                        });
                      })()}
                    </div>
                  </div>
                </div>
              )}

              {/* ── Step 3: Access & Organization ── */}
              {currentStep === 3 && (
                <div className="space-y-5" data-testid="dp-step-access">
                  {/* Owning Team — resolved automatically, never picked by
                      hand (a standard_user/team_admin only has one team). */}
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.team')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <p
                        data-testid="dp-team-status"
                        data-state={
                          isTeamsBusy
                            ? 'loading'
                            : teamsError
                              ? 'error'
                              : formData.teamData.id
                                ? 'ready'
                                : 'missing'
                        }
                        data-team-id={formData.teamData.id || undefined}
                        aria-live="polite"
                        className={`text-[13px] ${
                          teamsError || (!isTeamsBusy && !formData.teamData.id)
                            ? 'text-red-500'
                            : 'text-[#717171]'
                        }`}
                      >
                        {isTeamsBusy
                          ? t('common.loading')
                          : teamsError
                            ? t('dataProduct.add.failedToLoadTeams')
                            : formData.teamData.name ||
                              t('errors.teamRequired')}
                      </p>
                      {/* SPEED-821 review: a failed lookup must not be
                          terminal for the wizard session — retry re-fetches
                          without resetting anything the user has typed. */}
                      {teamsError && !isTeamsBusy && (
                        <button
                          type="button"
                          onClick={() => refetchTeams()}
                          data-testid="dp-team-retry"
                          className="text-[13px] font-medium text-primary hover:underline"
                        >
                          {t('common.retry')}
                        </button>
                      )}
                    </div>
                    <p className="text-[12px] text-[#717171]">
                      {t('dataProduct.add.teamInfo')}
                    </p>
                  </div>

                  {/* Access Type */}
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.accessType')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <Select
                      data-testid="dp-access-type"
                      value={formData.access_type}
                      onValueChange={(value) => {
                        handleInputChange('access_type', value);
                        if (value !== 'public')
                          handleInputChange('enable_preview', false);
                      }}
                      placeholder="Select access level"
                    >
                      <SelectItem value="public">
                        <div className="flex items-center gap-2">
                          <Globe className="w-4 h-4" />
                          <span>{t('accessType.public')}</span>
                        </div>
                      </SelectItem>
                      <SelectItem value="private">
                        <div className="flex items-center gap-2">
                          <Lock className="w-4 h-4" />
                          <span>{t('accessType.private')}</span>
                        </div>
                      </SelectItem>
                      <SelectItem value="teamonly">
                        <div className="flex items-center gap-2">
                          <Shield className="w-4 h-4" />
                          <span>{t('accessType.teamOnly')}</span>
                        </div>
                      </SelectItem>
                    </Select>
                    <p className="text-[12px] text-[#717171]">
                      Who should have access to this product?
                    </p>
                  </div>

                  {/* Enable Preview (public only) */}
                  {formData.access_type === 'public' && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <label className="flex items-center justify-between p-3 border border-[#EBE6E8] rounded-[8px] cursor-pointer hover:bg-gray-50">
                        <div className="flex items-center gap-2">
                          <Shield className="w-4 h-4 text-primary" />
                          <span className="text-[13px] font-medium text-[#0B0B0B]">
                            {t('addDataProduct.enablePreview')}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          aria-label={t('addDataProduct.enablePreview')}
                          checked={formData.enable_preview}
                          onChange={(e) =>
                            handleInputChange(
                              'enable_preview',
                              e.target.checked
                            )
                          }
                          className="w-4 h-4 accent-primary"
                        />
                      </label>
                    </motion.div>
                  )}

                  {/* Domain */}
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.domain')}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    {isDomainsLoading ? (
                      <InlineLoader />
                    ) : domainsError ? (
                      <p className="text-[13px] text-red-500">
                        {t('dataProduct.add.failedToLoadDomains')}
                      </p>
                    ) : (
                      <Select
                        data-testid="dp-domain"
                        value={formData.domain}
                        onValueChange={(value) =>
                          handleInputChange('domain', value)
                        }
                        placeholder="Select domain"
                      >
                        {domains?.map((domain: Domain) => (
                          <SelectItem key={domain.id} value={domain.id}>
                            {domain.name}
                          </SelectItem>
                        ))}
                      </Select>
                    )}
                    <p className="text-[12px] text-[#717171]">
                      Which business domain does this belong to?
                    </p>
                  </div>

                  {/* Tags combobox */}
                  <div className="space-y-2">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      {t('dataProduct.add.tags')}{' '}
                      <span className="text-red-500">*</span>
                    </label>

                    {/* Selected tag pills */}
                    {formData.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {formData.tags.map((id) => {
                          const tag = tags.find((t: Tag) => t.id === id);
                          if (!tag) return null;
                          return (
                            <span
                              key={id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-primary/10 text-primary rounded-full text-[12px] font-medium"
                            >
                              <TagIcon className="w-3 h-3" />
                              {tag.name}
                              <button
                                type="button"
                                onClick={() => handleTagRemove(id)}
                                className="ml-0.5 hover:text-primary-hover transition-colors"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Combobox input + dropdown */}
                    <div ref={tagDropdownRef} className="relative">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9ca3af] pointer-events-none" />
                        <input
                          data-testid="dp-tags-search"
                          type="text"
                          value={tagSearch}
                          onChange={(e) => {
                            setTagSearch(e.target.value);
                            setTagDropdownOpen(true);
                          }}
                          onFocus={() => setTagDropdownOpen(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const exact = tags.find(
                                (t: Tag) =>
                                  t.name.toLowerCase() ===
                                    tagSearch.toLowerCase() &&
                                  !formData.tags.includes(t.id)
                              );
                              if (exact) handleTagSelect(exact.id);
                              else if (tagSearch.trim()) handleTagCreate();
                            }
                            if (e.key === 'Escape') setTagDropdownOpen(false);
                          }}
                          placeholder={
                            isTagsLoading
                              ? t('common.loading')
                              : 'Search or create tags…'
                          }
                          disabled={isTagsLoading}
                          className="w-full pl-9 pr-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors bg-white disabled:opacity-50"
                        />
                      </div>

                      {tagDropdownOpen && !isTagsLoading && (
                        <div className="absolute z-20 mt-1 w-full bg-white border border-[#EBE6E8] rounded-[8px] shadow-lg overflow-hidden">
                          {(() => {
                            const filtered = tags.filter(
                              (t: Tag) =>
                                t.name
                                  .toLowerCase()
                                  .includes(tagSearch.toLowerCase()) &&
                                !formData.tags.includes(t.id)
                            );
                            const hasExactMatch = tags.some(
                              (t: Tag) =>
                                t.name.toLowerCase() === tagSearch.toLowerCase()
                            );
                            return (
                              <>
                                {filtered.length > 0 ? (
                                  <ul className="max-h-48 overflow-y-auto py-1">
                                    {filtered.map((tag: Tag) => (
                                      <li key={tag.id}>
                                        <button
                                          data-testid="dp-tag-option"
                                          data-tag-name={tag.name}
                                          type="button"
                                          onMouseDown={(e) =>
                                            e.preventDefault()
                                          }
                                          onClick={() =>
                                            handleTagSelect(tag.id)
                                          }
                                          className="w-full text-left px-3 py-2 text-[13px] text-[#0B0B0B] hover:bg-primary/5 hover:text-primary transition-colors flex items-center gap-2"
                                        >
                                          <TagIcon className="w-3.5 h-3.5 text-[#9ca3af] flex-shrink-0" />
                                          {tag.name}
                                        </button>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  !tagSearch && (
                                    <p className="px-3 py-2 text-[12px] text-[#717171]">
                                      Type to search or create a tag
                                    </p>
                                  )
                                )}

                                {tagSearch.trim() && !hasExactMatch && (
                                  <>
                                    {filtered.length > 0 && (
                                      <div className="h-px bg-[#EBE6E8]" />
                                    )}
                                    <button
                                      type="button"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={handleTagCreate}
                                      disabled={isCreatingTag}
                                      className="w-full text-left px-3 py-2 text-[13px] text-primary hover:bg-primary/5 transition-colors flex items-center gap-2 font-medium disabled:opacity-50"
                                    >
                                      {isCreatingTag ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Plus className="w-3.5 h-3.5" />
                                      )}
                                      Create &ldquo;{tagSearch.trim()}&rdquo;
                                    </button>
                                  </>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                    <p className="text-[12px] text-[#717171]">
                      Search existing tags or type a new name to create one
                    </p>
                  </div>
                </div>
              )}

              {/* ── Step 4: Data Contract ── */}
              {currentStep === 4 && (
                <div className="space-y-5" data-testid="dp-step-contract">
                  <div className="space-y-1.5">
                    <label className="block text-[13px] font-medium text-[#0B0B0B]">
                      Search or Select Data Contract{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9ca3af] pointer-events-none" />
                      <input
                        data-testid="dp-contract-search"
                        type="text"
                        value={contractSearch}
                        onChange={(e) => setContractSearch(e.target.value)}
                        placeholder="Search contracts..."
                        className="w-full pl-9 pr-3 py-2 border border-[#EBE6E8] rounded-[8px] text-[13px] text-[#0B0B0B] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[13px] font-medium text-[#0B0B0B]">
                      Available Contracts
                    </p>
                    {isContractsLoading ? (
                      <div className="flex items-center gap-2 py-4 text-[#717171]">
                        <motion.div
                          animate={{ rotate: 360 }}
                          transition={{
                            duration: 1,
                            repeat: Infinity,
                            ease: 'linear',
                          }}
                          className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full"
                        />
                        <span className="text-[13px]">
                          {t('dataContract.loading')}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto">
                        {contractsData
                          ?.slice(0, 5)
                          .map((contract: DataContract) => {
                            const isSelected =
                              selectedContractId === contract.id;
                            return (
                              <button
                                data-testid="dp-contract-option"
                                data-contract-name={contract.name}
                                key={contract.id}
                                type="button"
                                onClick={() => {
                                  setSelectedContractId(contract.id);
                                  setSelectedContractName(contract.name);
                                }}
                                className={`w-full text-left px-4 py-3 rounded-[8px] border transition-all ${
                                  isSelected
                                    ? 'border-primary bg-primary/5'
                                    : 'border-[#EBE6E8] hover:border-gray-300 hover:bg-gray-50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div>
                                    <p
                                      className={`text-[13px] font-medium ${isSelected ? 'text-primary' : 'text-[#0B0B0B]'}`}
                                    >
                                      {contract.name}
                                    </p>
                                    {contract.description?.purpose && (
                                      <p className="text-[12px] text-[#717171] mt-0.5">
                                        {contract.description.purpose}
                                      </p>
                                    )}
                                  </div>
                                  {isSelected && (
                                    <Check className="w-4 h-4 text-primary flex-shrink-0" />
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        {contractsData?.length === 0 && (
                          <p className="text-[13px] text-[#717171] py-4 text-center">
                            No contracts found
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── Step 5: Review & Create ── */}
              {currentStep === 5 && (
                <div className="space-y-1" data-testid="dp-step-review">
                  {[
                    { label: 'Product Name', value: formData.name },
                    { label: 'Purpose', value: formData.description.purpose },
                    {
                      label: 'Limitations',
                      value: formData.description.limitations,
                    },
                    { label: 'Usage', value: formData.description.usage },
                    {
                      label: 'Start Date',
                      value: formData.scheduleDate?.toLocaleDateString(),
                    },
                    {
                      label: 'Execution Interval',
                      value: formData.scheduleInterval,
                    },
                    { label: 'Data Pipeline', value: formData.data_pipeline },
                    { label: 'Access Type', value: formData.access_type },
                    { label: 'Domain', value: domainName },
                    { label: 'Team', value: formData.teamData?.name },
                    { label: 'Tags', value: tagNames },
                    { label: 'Data Contract', value: selectedContractName },
                  ].map(({ label, value }) =>
                    value ? (
                      <div
                        key={label}
                        className="flex gap-4 py-2.5 border-b border-[#EBE6E8] last:border-0"
                      >
                        <span className="text-[13px] text-[#717171] w-44 flex-shrink-0">
                          {label}
                        </span>
                        <span className="text-[13px] font-medium text-[#0B0B0B]">
                          {value}
                        </span>
                      </div>
                    ) : null
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── Footer ── */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[#EBE6E8] bg-white">
          <button
            onClick={prevStep}
            disabled={currentStep === 0}
            className="flex items-center gap-1.5 h-[34px] px-4 border border-[#EBE6E8] hover:bg-gray-50 text-[#717171] disabled:opacity-40 disabled:cursor-not-allowed rounded-[6px] text-[13px] font-medium transition-colors"
            data-testid="dp-prev"
          >
            <ChevronLeft className="w-4 h-4" />
            {t('createProduct.prev')}
          </button>

          <div className="flex items-center gap-3">
            <button
              onClick={handleOnClose}
              className="h-[34px] px-4 text-[13px] text-[#717171] hover:text-[#0B0B0B] transition-colors"
              data-testid="dp-cancel"
            >
              {t('dataContract.addDataContract.buttons.cancel')}
            </button>

            {isLastStep ? (
              <button
                onClick={handleSubmit}
                disabled={isTeamsBusy || !!teamsError || !formData.teamData.id}
                className="flex items-center gap-1.5 h-[34px] px-5 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid="dp-create"
              >
                <Check className="w-4 h-4" />
                {t('dataProduct.add.name') ? 'Create Data Product' : 'Create'}
              </button>
            ) : (
              <button
                onClick={nextStep}
                disabled={!isStepValid(currentStep)}
                className="flex items-center gap-1.5 h-[34px] px-5 bg-primary hover:bg-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium transition-colors"
                data-testid="dp-next"
              >
                {t('dataProduct.add.nextButton')}
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};

export default AddDataProduct;
