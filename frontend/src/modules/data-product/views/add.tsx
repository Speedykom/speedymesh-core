import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { DatePicker, Select, SelectItem } from '@tremor/react';
import Input from '@/common/components/ui/Input/Input';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import {
  Clock,
  Lock,
  Globe,
  Shield,
  FileText,
  Check,
  Search,
  Zap,
  X,
  ClipboardList,
  Loader2,
  Tag as TagIcon,
} from 'lucide-react';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { useFormDraft } from '@/common/hooks/use-form-draft';
import { DraftBanner } from '@/common/components/ui/DraftBanner';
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
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { useListDataContractsQuery } from '@/modules/data-contract/data-contract';
import type { DataContract } from '@/modules/data-contract/interface';
import Button from '@/common/components/ui/Button';
import { SearchInput } from '@/common/components/ui/SearchInput';

interface AddDataProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onCreationSuccess?: () => void;
}

type Tag = { id: string; name: string };

const STEPS: EntityModalStep[] = [
  {
    label: 'Basic Info',
    icon: FileText,
    title: 'Basic Information',
    subtitle: 'Give your data product a clear name and description.',
  },
  {
    label: 'Schedule',
    icon: Clock,
    title: 'Schedule Configuration',
    subtitle: 'Set when this data product should be generated and updated.',
  },
  {
    label: 'Pipeline',
    icon: Zap,
    title: 'Data Pipeline',
    subtitle: 'Select which data pipeline feeds this product.',
  },
  {
    label: 'Access & Org',
    icon: Lock,
    title: 'Access & Organization',
    subtitle:
      'Define who can access this product and which domain it belongs to.',
  },
  {
    label: 'Contract',
    icon: Search,
    title: 'Data Contract',
    subtitle:
      'Link this product to a data contract that defines its structure and quality standards.',
  },
  {
    label: 'Review',
    icon: ClipboardList,
    title: 'Review & Create',
    subtitle: 'Review your configuration before creating the data product.',
  },
];

const TOTAL_STEPS = STEPS.length;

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
  const [createdProduct, setCreatedProduct] = useState<string | null>(null);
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

  type DataProductDraft = {
    formData: Omit<typeof initialState, 'scheduleDate'> & {
      scheduleDate?: string;
    };
    selectedContractId: string;
    selectedContractName: string;
    currentStep: number;
  };

  const { loadDraft, saveDraft, clearDraft } =
    useFormDraft<DataProductDraft>('data-product');
  const [pendingDraft, setPendingDraft] = useState<DataProductDraft | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) {
      setPendingDraft(null);
      return;
    }
    setPendingDraft(loadDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const continueDraft = () => {
    if (!pendingDraft) return;
    setFormData({
      ...pendingDraft.formData,
      scheduleDate: pendingDraft.formData.scheduleDate
        ? new Date(pendingDraft.formData.scheduleDate)
        : undefined,
    });
    setSelectedContractId(pendingDraft.selectedContractId);
    setSelectedContractName(pendingDraft.selectedContractName);
    setCurrentStep(pendingDraft.currentStep);
    setVisitedSteps(
      new Set(Array.from({ length: pendingDraft.currentStep + 1 }, (_, i) => i))
    );
    setPendingDraft(null);
  };

  const discardDraft = () => {
    clearDraft();
    setPendingDraft(null);
  };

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const hasDraftContent = () =>
    !!(
      formData.name ||
      formData.description.purpose ||
      formData.description.limitations ||
      formData.description.usage ||
      formData.data_pipeline ||
      formData.scheduleDate ||
      formData.scheduleInterval ||
      formData.access_type ||
      formData.domain ||
      formData.tags.length ||
      selectedContractId
    );

  const persistDraft = () => {
    // A product was just created — the confirmation screen is showing and
    // the draft was already cleared; don't resurrect it from stale formData.
    if (createdProduct) return;
    if (hasDraftContent()) {
      saveDraft({
        formData: {
          ...formData,
          scheduleDate: formData.scheduleDate?.toISOString(),
        },
        selectedContractId,
        selectedContractName,
        currentStep,
      });
    } else {
      clearDraft();
    }
  };

  // Autosave the draft while the form is open, so in-progress input survives
  // a browser refresh/crash rather than only an explicit close. Skipped while
  // a previous draft is still awaiting the user's continue/discard choice, so
  // it isn't clobbered by the still-blank form underneath the banner.
  useEffect(() => {
    if (!isOpen || pendingDraft || createdProduct) return;
    const id = setTimeout(persistDraft, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    pendingDraft,
    createdProduct,
    formData,
    selectedContractId,
    selectedContractName,
    currentStep,
  ]);

  const handleOnClose = () => {
    if (!pendingDraft) persistDraft();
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

      setCreatedProduct(formData.name);
      if (onCreationSuccess) onCreationSuccess();
      clearDraft();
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

  if (createdProduct) {
    return (
      <ConfirmationModal
        variant="success"
        solidIcon
        title={t('dataProduct.add.successTitle')}
        message={t('dataProduct.add.success')}
        detail={createdProduct}
        confirmLabel={t('buttons.close')}
        onClose={() => {
          setCreatedProduct(null);
          handleOnClose();
        }}
      />
    );
  }

  const domainName = domains?.find(
    (d: Domain) => d.id === formData.domain
  )?.name;
  const tagNames = formData.tags
    .map((id) => tags.find((t: Tag) => t.id === id)?.name)
    .filter(Boolean)
    .join(', ');

  return (
    <EntityModal
      isOpen={isOpen}
      onClose={handleOnClose}
      title={t('createProduct.addDataTitle')}
      subtitle={t('createProduct.addDataDesc')}
      steps={STEPS}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={setCurrentStep}
      onPrevious={prevStep}
      onNext={nextStep}
      onSubmit={handleSubmit}
      isSubmitDisabled={isTeamsBusy || !!teamsError || !formData.teamData.id}
      previousLabel={t('createProduct.prev')}
      nextLabel={t('buttons.next')}
      submitLabel={t('dataProduct.list.createDataProductButton')}
      cancelLabel={t('buttons.cancel')}
      data-testid="dp-add-panel"
      closeTestId="dp-add-close"
      prevTestId="dp-prev"
      nextTestId="dp-next"
      cancelTestId="dp-cancel"
      submitTestId="dp-create"
    >
      {pendingDraft && (
        <DraftBanner
          onContinue={continueDraft}
          onDiscard={discardDraft}
          testId="dp-draft-banner"
        />
      )}

      {/* ── Step 0: Basic Information ── */}
      {currentStep === 0 && (
        <div className="space-y-5" data-testid="dp-step-basic">
          {/* Name */}
          <Input
            data-testid="dp-name"
            label={t('dataProduct.add.name')}
            required
            value={formData.name}
            placeholder="e.g., Customer Analytics, Sales Dashboard"
            onChange={(e) => {
              handleInputChange('name', e.target.value);
              setNameError('');
            }}
            error={nameError}
          />
          <p className="text-[12px] text-[#717171] mt-1">
            This will be the main title for your data product
          </p>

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
                  label: t('dataContract.addDataContract.labels.purpose'),
                  placeholder: t(
                    'dataProduct.add.descriptionPurposePlaceholder'
                  ),
                },
                {
                  key: 'limitations' as const,
                  label: t('dataContract.addDataContract.labels.limitations'),
                  placeholder: t(
                    'dataProduct.add.descriptionLimitationsPlaceholder'
                  ),
                },
                {
                  key: 'usage' as const,
                  label: t('dataContract.addDataContract.labels.usage'),
                  placeholder: t('dataProduct.add.descriptionUsagePlaceholder'),
                },
              ] as const
            ).map((field) => (
              <Textarea
                key={field.key}
                data-testid={`dp-desc-${field.key}`}
                label={field.label}
                value={formData.description[field.key]}
                onChange={(e) =>
                  handleInputChange('description', {
                    [field.key]: e.target.value,
                  })
                }
                placeholder={field.placeholder}
              />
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
              onValueChange={(date) => handleInputChange('scheduleDate', date)}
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
            <SearchInput
              data-testid="dp-pipeline-search"
              value={pipelineSearch}
              onChange={setPipelineSearch}
              debounceMs={0}
              placeholder={t('createProduct.pipelineSearchPlaceholder')}
            />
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
                    p.name.toLowerCase().includes(pipelineSearch.toLowerCase())
                );
                if (!available.length)
                  return (
                    <p className="text-[13px] text-[#717171] py-4 text-center">
                      No pipelines found
                    </p>
                  );
                return available.map((pipeline) => {
                  const isSelected = formData.data_pipeline === pipeline.name;
                  return (
                    <button
                      data-testid="dp-pipeline-option"
                      data-pipeline-name={pipeline.name}
                      key={pipeline.name}
                      type="button"
                      onClick={() =>
                        handleInputChange('data_pipeline', pipeline.name)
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
                    : formData.teamData.name || t('errors.teamRequired')}
              </p>
              {/* SPEED-821 review: a failed lookup must not be
                  terminal for the wizard session — retry re-fetches
                  without resetting anything the user has typed. */}
              {teamsError && !isTeamsBusy && (
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => refetchTeams()}
                  data-testid="dp-team-retry"
                >
                  {t('buttons.retry')}
                </Button>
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
                    handleInputChange('enable_preview', e.target.checked)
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
              <p className="text-[13px] text-[#717171]">
                {t('common.loading')}
              </p>
            ) : domainsError ? (
              <p className="text-[13px] text-red-500">
                {t('dataProduct.add.failedToLoadDomains')}
              </p>
            ) : (
              <Select
                data-testid="dp-domain"
                value={formData.domain}
                onValueChange={(value) => handleInputChange('domain', value)}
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
                        className="hover:text-red-500 transition-colors ml-0.5"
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
              <Input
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
                        t.name.toLowerCase() === tagSearch.toLowerCase() &&
                        !formData.tags.includes(t.id)
                    );
                    if (exact) handleTagSelect(exact.id);
                    else if (tagSearch.trim()) handleTagCreate();
                  }
                  if (e.key === 'Escape') setTagDropdownOpen(false);
                }}
                placeholder={
                  isTagsLoading ? t('common.loading') : 'Search or create tags…'
                }
                disabled={isTagsLoading}
                leadingIcon={<Search className="w-4 h-4" />}
              />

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
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleTagSelect(tag.id)}
                                  className="w-full text-left px-3 py-2 text-[13px] text-[#0B0B0B] hover:bg-primary/5 hover:text-primary transition-colors flex items-center gap-2"
                                >
                                  <TagIcon className="w-3.5 h-3.5 text-primary flex-shrink-0" />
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
                                <TagIcon className="w-3.5 h-3.5" />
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
            <SearchInput
              data-testid="dp-contract-search"
              value={contractSearch}
              onChange={setContractSearch}
              placeholder={t('createProduct.contractSearchPlaceholder')}
            />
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
                <span className="text-[13px]">{t('dataContract.loading')}</span>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {contractsData?.slice(0, 5).map((contract: DataContract) => {
                  const isSelected = selectedContractId === contract.id;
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
    </EntityModal>
  );
};

export default AddDataProduct;
