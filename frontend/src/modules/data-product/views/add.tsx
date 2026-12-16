import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { DatePicker } from '@tremor/react';
import Input from '@/common/components/ui/Input/Input';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import {
  Clock,
  Lock,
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
import {
  useTourWindow,
  useTourWindowStep,
} from '@/common/components/tour/useTourWindow';
import { DraftBanner } from '@/common/components/ui/DraftBanner';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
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

const TOTAL_STEPS = 6;

/** The wizard's steps, written in the language the person chose. */
const buildSteps = (t: (key: string) => string): EntityModalStep[] => [
  {
    label: t('dataProduct.add.steps.basic.label'),
    icon: FileText,
    title: t('dataProduct.add.steps.basic.title'),
    subtitle: t('dataProduct.add.steps.basic.subtitle'),
  },
  {
    label: t('dataProduct.add.steps.schedule.label'),
    icon: Clock,
    title: t('dataProduct.add.steps.schedule.title'),
    subtitle: t('dataProduct.add.steps.schedule.subtitle'),
  },
  {
    label: t('dataProduct.add.steps.pipeline.label'),
    icon: Zap,
    title: t('dataProduct.add.steps.pipeline.title'),
    subtitle: t('dataProduct.add.steps.pipeline.subtitle'),
  },
  {
    label: t('dataProduct.add.steps.access.label'),
    icon: Lock,
    title: t('dataProduct.add.steps.access.title'),
    subtitle: t('dataProduct.add.steps.access.subtitle'),
  },
  {
    label: t('dataProduct.add.steps.contract.label'),
    icon: Search,
    title: t('dataProduct.add.steps.contract.title'),
    subtitle: t('dataProduct.add.steps.contract.subtitle'),
  },
  {
    label: t('dataProduct.add.steps.review.label'),
    icon: ClipboardList,
    title: t('dataProduct.add.steps.review.title'),
    subtitle: t('dataProduct.add.steps.review.subtitle'),
  },
];

const AddDataProduct: React.FC<AddDataProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
  onCreationSuccess,
}) => {
  const { t } = useTranslation();
  const steps = useMemo(() => buildSteps(t), [t]);
  const { formatDate } = useDateFormat();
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
  // The guided tour can show this window, or walk someone through it.
  const tourWindow = useTourWindow('create-data-product');
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));

  // Pipeline search state (step 2)
  const [pipelineSearch, setPipelineSearch] = useState('');

  // Contract search state (step 4)
  const [contractSearch, setContractSearch] = useState('');
  const { data: contractsData, isLoading: isContractsLoading } =
    useListDataContractsQuery({
      searchName: contractSearch,
      active: true,
      owned: true,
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
  const [formError, setFormError] = useState('');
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
    setFormError('');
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
    // A look-only tour shows an empty form: it must neither save nor clear a
    // draft someone left.
    if (tourWindow.shown) return;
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

  useTourWindowStep('create-data-product', isOpen, setCurrentStep);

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
      if (newTag && !formData.tags.includes(newTag.id)) {
        handleInputChange('tags', [...formData.tags, newTag.id]);
      }
      setTagSearch('');
      setTagDropdownOpen(false);
    } catch {
      setFormError(t('tagDialog.failedToCreate'));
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
    setFormError('');
    if (
      !permittedCharactersRegex.test(formData.name) ||
      (nameCheck && !nameCheck.valid)
    ) {
      setFormError(t('errors.invalidDataProductName'));
      return;
    }
    if (nameCheck?.exists) {
      setFormError(t('errors.nameExists'));
      return;
    }
    // SPEED-821: never submit while the team lookup is unresolved — the
    // server re-verifies this anyway, but failing loudly here is what turns
    // a mysterious "Team is required" into an actionable error.
    if (teamsError) {
      setFormError(t('dataProduct.add.failedToLoadTeams'));
      return;
    }
    if (isTeamsBusy || !formData.teamData.id) {
      setFormError(t('errors.teamRequired'));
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
        data_contract_id: selectedContractId,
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
        setFormError(
          procErr?.data?.message ||
            procErr?.data?.detail ||
            procErr?.message ||
            t('addLightweightProduct.errors.processError')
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
        // Only the banner here, not the Name field's error: by final submit
        // the wizard is several steps past the Name field, so a field-level
        // error would be invisible without a step-jump back — the live
        // check on step 0 already catches the common case.
        setFormError(t('errors.nameExists'));
      } else {
        setFormError(
          error?.data?.message ||
            error?.data?.detail ||
            error?.message ||
            t('dataProduct.add.error')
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
      steps={steps}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={setCurrentStep}
      onPrevious={prevStep}
      onNext={nextStep}
      onSubmit={handleSubmit}
      isSubmitDisabled={isTeamsBusy || !!teamsError || !formData.teamData.id}
      error={formError}
      previousLabel={t('createProduct.prev')}
      nextLabel={t('buttons.next')}
      submitLabel={t('dataProduct.list.createDataProductButton')}
      cancelLabel={t('buttons.cancel')}
      data-testid="dp-add-panel"
      dockedForTour={tourWindow.docked}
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
            placeholder={t('dataProduct.add.namePlaceholder')}
            onChange={(e) => {
              handleInputChange('name', e.target.value);
              setNameError('');
            }}
            error={nameError}
          />
          <p className="text-[12px] text-muted mt-1">
            {t('dataProduct.add.hints.mainTitle')}
          </p>

          {/* Description */}
          <div className="space-y-4 pt-1" data-testid="dp-description">
            <p className="text-[13px] font-medium text-ink">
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
            <label className="block text-[13px] font-medium text-ink">
              {t('dataProduct.add.scheduleDate')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <DatePicker
              data-testid="dp-schedule-date"
              // Whether a date is chosen, for the guided walkthrough.
              data-has-value={formData.scheduleDate ? 'true' : 'false'}
              minDate={new Date()}
              value={formData.scheduleDate}
              onValueChange={(date) => handleInputChange('scheduleDate', date)}
              placeholder={t('createProduct.placeholderAddDate')}
            />
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.hints.firstRun')}
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">
              {t('dataProduct.add.scheduleInterval')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <Dropdown
              data-testid="dp-interval"
              placeholder={t('dataProduct.add.selectSchedule')}
              value={formData.scheduleInterval || null}
              onChange={(value) => handleInputChange('scheduleInterval', value)}
              options={[
                { value: '@once', label: t('schedule_intervals.once') },
                { value: '@hourly', label: t('schedule_intervals.hourly') },
                { value: '@daily', label: t('schedule_intervals.daily') },
                { value: '@weekly', label: t('schedule_intervals.weekly') },
                { value: '@monthly', label: t('schedule_intervals.monthly') },
                { value: '@yearly', label: t('schedule_intervals.yearly') },
              ]}
            />
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.hints.frequency')}
            </p>
          </div>
        </div>
      )}

      {/* ── Step 2: Data Pipeline ── */}
      {currentStep === 2 && (
        <div className="space-y-5" data-testid="dp-step-pipeline">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">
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
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.hints.chooseSource')}
            </p>
          </div>

          <div className="space-y-2" data-testid="dp-pipeline-list">
            <p className="text-[13px] font-medium text-ink">
              {t('dataProduct.add.hints.availablePipelines')}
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
                    <p className="text-[13px] text-muted py-4 text-center">
                      {t('dataProduct.add.hints.noPipelines')}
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
                          : 'border-hairline hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p
                            className={`text-[13px] font-medium ${isSelected ? 'text-primary' : 'text-ink'}`}
                          >
                            {pipeline.name}
                          </p>
                          <p className="text-[12px] text-muted mt-0.5">
                            {t('dataProduct.add.hints.pipelineStatus')}{' '}
                            <span className="text-primary font-medium">
                              {t('dataProduct.add.hints.available')}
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
            <label className="block text-[13px] font-medium text-ink">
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
                    : 'text-muted'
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
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.teamInfo')}
            </p>
          </div>

          {/* Access Type */}
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">
              {t('dataProduct.add.visibility')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <Dropdown
              data-testid="dp-access-type"
              value={formData.access_type || null}
              onChange={(value) => {
                handleInputChange('access_type', value);
                if (value !== 'public')
                  handleInputChange('enable_preview', false);
              }}
              placeholder={t('dataProduct.list.selectVisibilityPlaceholder')}
              options={[
                { value: 'public', label: t('accessType.public') },
                { value: 'private', label: t('accessType.private') },
                { value: 'teamonly', label: t('accessType.teamOnly') },
              ]}
            />
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.hints.whoAccess')}
            </p>
          </div>

          {/* Enable Preview (public only) */}
          {formData.access_type === 'public' && (
            <motion.div
              data-testid="dp-enable-preview"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <label className="flex items-center justify-between p-3 border border-hairline rounded-[8px] cursor-pointer hover:bg-gray-50">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-primary" />
                  <span className="text-[13px] font-medium text-ink">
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
            <label className="block text-[13px] font-medium text-ink">
              {t('dataProduct.add.domain')}{' '}
              <span className="text-red-500">*</span>
            </label>
            {isDomainsLoading ? (
              <p className="text-[13px] text-muted">{t('common.loading')}</p>
            ) : domainsError ? (
              <p className="text-[13px] text-red-500">
                {t('dataProduct.add.failedToLoadDomains')}
              </p>
            ) : (
              <Dropdown
                data-testid="dp-domain"
                value={formData.domain || null}
                onChange={(value) => handleInputChange('domain', value)}
                placeholder={t('dataProduct.add.selectDomainPlaceholder')}
                options={(domains ?? []).map((domain: Domain) => ({
                  value: domain.id,
                  label: domain.name,
                }))}
              />
            )}
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.hints.whichDomain')}
            </p>
          </div>

          {/* Tags combobox */}
          <div className="space-y-2" data-testid="dp-tags">
            <label className="block text-[13px] font-medium text-ink">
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
                    // Compare names in any case, without spaces.
                    const wanted = tagSearch.trim().toLowerCase();
                    const exact = tags.find(
                      (t: Tag) => t.name.toLowerCase() === wanted
                    );
                    if (exact && !formData.tags.includes(exact.id))
                      handleTagSelect(exact.id);
                    else if (exact) setTagDropdownOpen(true);
                    else if (wanted) handleTagCreate();
                  }
                  if (e.key === 'Escape' && tagDropdownOpen) {
                    // Handled here, so the wizard around it stays open.
                    e.preventDefault();
                    setTagDropdownOpen(false);
                  }
                }}
                placeholder={
                  isTagsLoading
                    ? t('common.loading')
                    : t('createProduct.tagSearchPlaceholder')
                }
                disabled={isTagsLoading}
                leadingIcon={<Search className="w-4 h-4" />}
              />

              {tagDropdownOpen && !isTagsLoading && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-hairline rounded-[8px] shadow-lg overflow-hidden">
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
                        t.name.toLowerCase() === tagSearch.trim().toLowerCase()
                    );
                    const alreadyAdded = tags.find(
                      (t: Tag) =>
                        t.name.toLowerCase() ===
                          tagSearch.trim().toLowerCase() &&
                        formData.tags.includes(t.id)
                    );
                    return (
                      <>
                        {alreadyAdded && (
                          <p
                            data-testid="dp-tag-already-added"
                            className="px-3 py-2 text-[12px] text-muted"
                          >
                            {t('tagDialog.alreadyAdded', {
                              name: alreadyAdded.name,
                            })}
                          </p>
                        )}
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
                                  className="w-full text-left px-3 py-2 text-[13px] text-ink hover:bg-primary/5 hover:text-primary transition-colors flex items-center gap-2"
                                >
                                  <TagIcon className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                                  {tag.name}
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          !tagSearch && (
                            <p className="px-3 py-2 text-[12px] text-muted">
                              {t('dataProduct.add.hints.tagSearch')}
                            </p>
                          )
                        )}

                        {tagSearch.trim() && !hasExactMatch && (
                          <>
                            {filtered.length > 0 && (
                              <div className="h-px bg-hairline" />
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
                              {t('tagDialog.createTag', {
                                name: tagSearch.trim(),
                              })}
                            </button>
                          </>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
            <p className="text-[12px] text-muted">
              {t('dataProduct.add.hints.tagSearchHelp')}
            </p>
          </div>
        </div>
      )}

      {/* ── Step 4: Data Contract ── */}
      {currentStep === 4 && (
        <div className="space-y-5" data-testid="dp-step-contract">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-ink">
              {t('dataProduct.add.hints.searchContract')}{' '}
              <span className="text-red-500">*</span>
            </label>
            <SearchInput
              data-testid="dp-contract-search"
              value={contractSearch}
              onChange={setContractSearch}
              placeholder={t('createProduct.contractSearchPlaceholder')}
            />
          </div>

          <div className="space-y-2" data-testid="dp-contract-list">
            <p className="text-[13px] font-medium text-ink">
              {t('dataProduct.add.hints.availableContracts')}
            </p>
            {isContractsLoading ? (
              <div className="flex items-center gap-2 py-4 text-muted">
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
                          : 'border-hairline hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p
                            className={`text-[13px] font-medium ${isSelected ? 'text-primary' : 'text-ink'}`}
                          >
                            {contract.name}
                          </p>
                          {contract.description?.purpose && (
                            <p className="text-[12px] text-muted mt-0.5">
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
                  <p className="text-[13px] text-muted py-4 text-center">
                    {t('dataProduct.add.hints.noContracts')}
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
            { label: t('dataProduct.add.review.name'), value: formData.name },
            {
              label: t('dataProduct.add.review.purpose'),
              value: formData.description.purpose,
            },
            {
              label: t('dataProduct.add.review.limitations'),
              value: formData.description.limitations,
            },
            {
              label: t('dataProduct.add.review.usage'),
              value: formData.description.usage,
            },
            {
              label: t('dataProduct.add.review.startDate'),
              value: formatDate(formData.scheduleDate),
            },
            {
              label: t('dataProduct.add.review.interval'),
              value: formData.scheduleInterval,
            },
            {
              label: t('dataProduct.add.review.pipeline'),
              value: formData.data_pipeline,
            },
            {
              label: t('dataProduct.add.review.visibility'),
              value: formData.access_type,
            },
            { label: t('dataProduct.add.review.domain'), value: domainName },
            {
              label: t('dataProduct.add.review.team'),
              value: formData.teamData?.name,
            },
            { label: t('dataProduct.add.review.tags'), value: tagNames },
            {
              label: t('dataProduct.add.review.contract'),
              value: selectedContractName,
            },
          ].map(({ label, value }) =>
            value ? (
              <div
                key={label}
                className="flex gap-4 py-2.5 border-b border-hairline last:border-0"
              >
                <span className="text-[13px] text-muted w-44 flex-shrink-0">
                  {label}
                </span>
                <span className="text-[13px] font-medium text-ink">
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
