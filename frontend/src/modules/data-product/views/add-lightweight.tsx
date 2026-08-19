import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Zap,
  X,
  ChevronLeft,
  ChevronRight,
  FileText,
  ClipboardList,
  Check,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  useCheckDataProductNameQuery,
  useCreateLightweightDataProductMutation,
  useListDomainsQuery,
} from '../data-product';
import type { Description, Team } from '../interface';
import {
  useCreateDataContractMutation,
  useCheckDataContractNameQuery,
} from '@/modules/data-contract/data-contract';
import {
  useCreatePipelineMutation,
  useCheckPipelineNameQuery,
} from '@/modules/pipeline/pipeline';
import type { TransformedDataContract } from '@/modules/data-contract/interface';
import { toast } from 'react-toastify';
import { useDebounce } from 'use-debounce';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { useCreateProcessMutation } from '@/modules/process/process';

import HopPipelineEditor from './lightweight/HopPipelineEditor';
import MinimalContractForm from './lightweight/MinimalContractForm';
import MinimalProductForm from './lightweight/MinimalProductForm';

interface AddLightweightProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onCreationSuccess?: () => void;
}

const STEP_LABELS = ['Pipeline', 'Contract', 'Details'] as const;

const STEP_META = [
  {
    icon: Zap,
    title: 'Data Pipeline',
    subtitle: 'Set up your Apache Hop pipeline.',
  },
  {
    icon: FileText,
    title: 'Data Contract',
    subtitle: 'Define your data schema and structure.',
  },
  {
    icon: ClipboardList,
    title: 'Product Details',
    subtitle: 'Configure metadata, domain, and tags.',
  },
];

const TOTAL_STEPS = STEP_LABELS.length;

const AddLightweightProduct: React.FC<AddLightweightProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
  onCreationSuccess,
}) => {
  const { t } = useTranslation();
  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [createLightweightDataProduct] =
    useCreateLightweightDataProductMutation();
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
  const { data: domainsData } = useListDomainsQuery();
  const [createDataContract] = useCreateDataContractMutation();
  const [createPipeline] = useCreatePipelineMutation();
  const [createProcess] = useCreateProcessMutation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [createdContractId, setCreatedContractId] = useState<string | null>(
    null
  );
  const [pipelineCreated, setPipelineCreated] = useState(false);
  const [selectedExistingContractId, setSelectedExistingContractId] = useState<
    string | null
  >(null);
  const [supersetRootUrl, setSupersetRootUrl] = useState<string | null>(null);

  const initialState = {
    name: '',
    description: { purpose: '', limitations: '', usage: '' } as Description,
    teamData: { id: '', name: '' } as Team,
    organization: '',
    tags: [] as string[],
    domain: '',
    scheduleDate: undefined as Date | undefined,
    scheduleInterval: '',
    pipelineData: { name: '', path: '', saved: false, isNew: true },
    contractData: {
      name: '',
      version: '1.0.0',
      description: { purpose: '', limitations: '', usage: '' },
      schema: [] as Array<{ name: string; type: string }>,
    },
  };

  const [formData, setFormData] = useState(initialState);
  const [debouncedName] = useDebounce(formData.name, 300);
  const permittedCharactersRegex = /^[^\s!@#$%^&*()+=[\]{}\\|;:'",<>/?]*$/;

  const { data: nameCheck, isFetching: isNameChecking } =
    useCheckDataProductNameQuery(debouncedName, {
      skip: !debouncedName || !permittedCharactersRegex.test(debouncedName),
    });
  const nameHasError =
    debouncedName === formData.name &&
    !isNameChecking &&
    !!(nameCheck && (nameCheck.exists === true || nameCheck.valid === false));

  const [debouncedContractName] = useDebounce(formData.contractData.name, 300);
  const { data: contractNameCheck, isFetching: isContractNameChecking } =
    useCheckDataContractNameQuery(debouncedContractName, {
      skip: !debouncedContractName || !!selectedExistingContractId,
    });
  const contractNameHasError =
    debouncedContractName === formData.contractData.name &&
    !isContractNameChecking &&
    !!(
      contractNameCheck &&
      (contractNameCheck.exists === true || contractNameCheck.valid === false)
    );

  const [debouncedPipelineName] = useDebounce(formData.pipelineData.name, 300);
  const { data: pipelineNameCheck, isFetching: isPipelineNameChecking } =
    useCheckPipelineNameQuery(debouncedPipelineName, {
      skip:
        !debouncedPipelineName ||
        !formData.pipelineData.isNew ||
        formData.pipelineData.saved ||
        !permittedCharactersRegex.test(debouncedPipelineName),
    });
  // Guard against stale RTK Query cache: only treat result as an error when the debounce
  // has caught up to the current input (avoids false positives during the 300ms window).
  const pipelineNameHasError =
    debouncedPipelineName === formData.pipelineData.name &&
    !isPipelineNameChecking &&
    !!(
      pipelineNameCheck &&
      (pipelineNameCheck.exists === true || pipelineNameCheck.valid === false)
    );

  // Auto-select the caller's own team silently — same as the main creation
  // flow. SPEED-821: while the lookup is in flight this returns early
  // (submission stays blocked via isTeamsBusy); once it settles empty or
  // denied, clear any stale team from a previous open instead of leaving it.
  useEffect(() => {
    if (!isOpen || isTeamsBusy) return;
    const team = teamsError ? undefined : teamsList?.teams?.[0];
    if (!team) {
      if (!formData.teamData.id && !formData.organization) return;
      setFormData((prev) => ({
        ...prev,
        teamData: { id: '', name: '' } as Team,
        organization: '',
      }));
      return;
    }
    if (formData.teamData.id === team.id) return;
    setFormData((prev) => ({
      ...prev,
      teamData: { id: team.id, name: team.name } as Team,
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

  const handleInputChange = (key: string, value: any) => {
    setFormData((prev) => {
      if (key === 'teamData') {
        const selected = teamsList?.teams?.find((t: any) => t.id === value?.id);
        return {
          ...prev,
          teamData: value,
          organization: selected?.organization || prev.organization || '',
        };
      }
      if (key === 'description') {
        return { ...prev, description: { ...prev.description, ...value } };
      }
      return { ...prev, [key]: value };
    });
    // Field key → error key mapping for cases where they differ
    const errorKeysToClear: Record<string, string[]> = {
      pipelineData: ['pipeline'],
      contractData: [
        'contractName',
        'contractPurpose',
        'contractLimitations',
        'contractUsage',
        'schema',
      ],
    };
    const keysToDelete = errorKeysToClear[key] ?? (errors[key] ? [key] : []);
    if (keysToDelete.length) {
      setErrors((prev) => {
        const next = { ...prev };
        keysToDelete.forEach((k) => delete next[k]);
        return next;
      });
    }
  };

  const handleOnClose = () => {
    setFormData(initialState);
    setCurrentStep(0);
    setErrors({});
    setCreatedContractId(null);
    setPipelineCreated(false);
    setSelectedExistingContractId(null);
    setSupersetRootUrl(null);
    onClose();
  };

  const validateStep0 = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.pipelineData.name) {
      newErrors.pipeline = t('addLightweightProduct.errors.pipelineRequired');
    } else if (!formData.pipelineData.saved) {
      newErrors.pipeline = t('addLightweightProduct.errors.pipelineNotSaved');
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep1 = () => {
    const newErrors: Record<string, string> = {};
    if (selectedExistingContractId) {
      // using an existing contract — no further validation needed
    } else {
      if (!formData.contractData.name) {
        newErrors.contractName = t(
          'addLightweightProduct.errors.contractNameRequired'
        );
      } else if (contractNameHasError) {
        newErrors.contractName = t(
          'addLightweightProduct.errors.contractNameAlreadyExists'
        );
      }
      if (!formData.contractData.description?.purpose?.trim()) {
        newErrors.contractPurpose = t(
          'addLightweightProduct.errors.purposeRequired'
        );
      }
      if (!formData.contractData.description?.limitations?.trim()) {
        newErrors.contractLimitations = t(
          'addLightweightProduct.errors.limitationsRequired'
        );
      }
      if (!formData.contractData.description?.usage?.trim()) {
        newErrors.contractUsage = t(
          'addLightweightProduct.errors.usageRequired'
        );
      }
      if (
        !formData.contractData.schema ||
        formData.contractData.schema.length === 0
      ) {
        newErrors.schema = t('addLightweightProduct.errors.schemaRequired');
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep2 = () => {
    const newErrors: Record<string, string> = {};
    if (!formData.name) {
      newErrors.name = t('addLightweightProduct.errors.nameRequired');
    } else if (
      nameCheck &&
      (nameCheck.exists === true || nameCheck.valid === false)
    ) {
      newErrors.name = t('addLightweightProduct.errors.nameAlreadyExists');
    }
    if (!formData.description?.purpose?.trim()) {
      newErrors.descriptionPurpose = t(
        'addLightweightProduct.errors.purposeRequired'
      );
    }
    if (!formData.description?.limitations?.trim()) {
      newErrors.descriptionLimitations = t(
        'addLightweightProduct.errors.limitationsRequired'
      );
    }
    if (!formData.description?.usage?.trim()) {
      newErrors.descriptionUsage = t(
        'addLightweightProduct.errors.usageRequired'
      );
    }
    if (formData.tags.length === 0) {
      newErrors.tags = t('addLightweightProduct.errors.tagsRequired');
    }
    if (!formData.domain) {
      newErrors.domain = t('addLightweightProduct.errors.domainRequired');
    }
    if (!formData.scheduleDate) {
      newErrors.scheduleDate = t(
        'addLightweightProduct.errors.scheduleDateRequired'
      );
    }
    if (!formData.scheduleInterval) {
      newErrors.scheduleInterval = t(
        'addLightweightProduct.errors.scheduleIntervalRequired'
      );
    }
    // SPEED-821: never let a failed/unresolved team lookup fall through to
    // submitting an empty team — fail loudly here instead.
    if (teamsError) {
      newErrors.team = t('dataProduct.add.failedToLoadTeams');
    } else if (isTeamsBusy || !formData.teamData.id) {
      newErrors.team = t('addLightweightProduct.errors.teamRequired');
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  useEffect(() => {
    setVisitedSteps((prev) => {
      const next = new Set(prev);
      next.add(currentStep);
      return next;
    });
  }, [currentStep]);

  const isStepValid = (step: number): boolean => {
    switch (step) {
      case 0:
        return (
          !!formData.pipelineData.name &&
          formData.pipelineData.saved &&
          !pipelineNameHasError &&
          !isPipelineNameChecking
        );
      case 1:
        return selectedExistingContractId
          ? true
          : !!formData.contractData.name &&
              !contractNameHasError &&
              !isContractNameChecking &&
              !!formData.contractData.description?.purpose?.trim() &&
              !!formData.contractData.description?.limitations?.trim() &&
              !!formData.contractData.description?.usage?.trim() &&
              formData.contractData.schema.length > 0;
      case 2:
        return (
          !!formData.name &&
          !nameHasError &&
          !isNameChecking &&
          !!formData.description?.purpose?.trim() &&
          !!formData.description?.limitations?.trim() &&
          !!formData.description?.usage?.trim() &&
          formData.tags.length > 0 &&
          !!formData.domain &&
          !!formData.scheduleDate &&
          !!formData.scheduleInterval &&
          !!formData.teamData.id &&
          !isTeamsBusy &&
          !teamsError
        );
      default:
        return false;
    }
  };

  const createContractIfNeeded = async (): Promise<string> => {
    if (createdContractId) return createdContractId;
    const mapType = (t: string) => {
      const v = (t || '').toLowerCase();
      if (v === 'number' || v === 'integer' || v === 'int') return 'integer';
      if (v === 'boolean' || v === 'bool') return 'boolean';
      if (v === 'date' || v === 'datetime' || v === 'timestamp')
        return 'timestamp';
      return 'string';
    };
    const yamlSchema = {
      name: formData.contractData.name,
      physicalType: 'table',
      properties: (formData.contractData.schema || []).map((f: any) => ({
        name: f.name,
        logicalType: mapType(f.type),
      })),
      example: [],
      quality: [],
    };
    const contractPayload: Partial<TransformedDataContract> = {
      apiVersion: '1.0.0',
      kind: 'DataContract',
      name: formData.contractData.name,
      version: formData.contractData.version || '1.0.0',
      description: {
        purpose: formData.contractData.description?.purpose ?? '',
        limitations: formData.contractData.description?.limitations ?? '',
        usage: formData.contractData.description?.usage ?? '',
      },
      status: 'active',
      team: [],
      schema: yamlSchema as any,
      servers: [],
    };
    const created = await createDataContract(contractPayload).unwrap();
    const id = (created as any)?.data?.id || (created as any)?.id;
    if (!id) throw new Error('Failed to create data contract');
    setCreatedContractId(id);
    return id;
  };

  const handleNext = () => {
    if (currentStep === 0) {
      if (!validateStep0()) return;
      setCurrentStep(1);
    } else if (currentStep === 1) {
      if (!validateStep1()) return;
      setCurrentStep(2);
    }
  };

  const handleSubmit = async () => {
    if (!validateStep2()) return;
    setIsSubmitting(true);
    try {
      // Create the pipeline first if it's a new one (deferred from step 0)
      if (formData.pipelineData.isNew && !pipelineCreated) {
        await createPipeline({
          name: formData.pipelineData.name,
          description: `Pipeline for ${formData.name} data product`,
          template: 'Blank-Pipeline.hpl',
        }).unwrap();
        setPipelineCreated(true);
      }

      const contractIdToUse =
        selectedExistingContractId ?? (await createContractIfNeeded());
      const teamPayload: Team = {
        id: formData.teamData.id,
        name: formData.teamData.name,
        members: [],
      };
      const payloadBody: any = {
        name: formData.name,
        description: {
          purpose: formData.description?.purpose ?? '',
          limitations: formData.description?.limitations ?? '',
          usage: formData.description?.usage ?? '',
        } as Description,
        team: teamPayload,
        organization: formData.organization,
        tags: formData.tags,
        domain: formData.domain,
        data_pipeline: formData.pipelineData.name,
        schedule_interval: formData.scheduleInterval || '@once',
        schedule_date: formData.scheduleDate
          ? formData.scheduleDate.toISOString().split('T')[0]
          : undefined,
        output_ports: [{ dataContractId: contractIdToUse }],
        input_ports: {},
        consumers: 'default_consumer',
        access_type: 'public',
      };

      const creation = await createLightweightDataProduct(payloadBody).unwrap();
      const createdId = creation?.data_product?.id;
      if (!createdId)
        throw new Error('Failed to retrieve created data product id');

      try {
        await createProcess({
          name: formData.name,
          id: formData.name,
          pipeline: formData.pipelineData.name,
          schedule_interval: payloadBody.schedule_interval,
          description: {
            purpose: formData.description?.purpose ?? '',
            limitations: formData.description?.limitations ?? '',
            usage: formData.description?.usage ?? '',
          },
          date:
            payloadBody.schedule_date ?? new Date().toISOString().split('T')[0],
        }).unwrap();
      } catch (procErr: any) {
        toast.error(
          procErr?.data?.message ||
            procErr?.data?.detail ||
            procErr?.message ||
            t('addLightweightProduct.errors.processError')
        );
        return;
      }

      setSupersetRootUrl(creation?.superset_root_url ?? null);
      toast.success(t('addLightweightProduct.success'));
      if (onCreationSuccess) onCreationSuccess();
      setCurrentStep(3);
    } catch (error: any) {
      toast.error(
        error?.data?.message ||
          error?.data?.detail ||
          error?.message ||
          t('addLightweightProduct.error')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDone = currentStep === 3;
  const wizardStep = Math.min(currentStep, 2);
  const StepIcon = STEP_META[wizardStep].icon;
  const stepTitle = STEP_META[wizardStep].title;
  const stepSubtitle = STEP_META[wizardStep].subtitle;

  return ReactDOM.createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-3 sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col overflow-hidden"
            style={{ maxHeight: '90vh' }}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#EBE6E8]">
              <div className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-primary" />
                <h2 className="text-[16px] font-semibold text-[#0B0B0B]">
                  {t('addLightweightProduct.title')}
                </h2>
              </div>
              <button
                onClick={handleOnClose}
                className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5 text-[#717171]" />
              </button>
            </div>

            {/* Step indicators */}
            {!isDone && (
              <div className="px-8 py-5 border-b border-[#EBE6E8]">
                <div className="flex items-start justify-center">
                  {STEP_LABELS.map((label, idx) => {
                    const isActive = idx === currentStep;
                    const wasVisited = visitedSteps.has(idx);
                    const isCompleted =
                      idx < currentStep || (wasVisited && isStepValid(idx));
                    const isClickable = isCompleted && !isActive;
                    return (
                      <div key={idx} className="flex items-start">
                        {/* Step node */}
                        <button
                          type="button"
                          disabled={!isClickable}
                          onClick={() => isClickable && setCurrentStep(idx)}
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
                              <span className="text-[14px]">{idx + 1}</span>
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
                        {idx < TOTAL_STEPS - 1 && (
                          <div className="w-24 mx-2 mt-5">
                            <div
                              className={`h-[2px] rounded-full transition-all duration-300 ${
                                idx < currentStep
                                  ? 'bg-primary'
                                  : 'bg-[#EBE6E8]'
                              }`}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step context header */}
            {!isDone && (
              <div className="flex items-center gap-3 px-6 py-3 border-b border-[#EBE6E8]">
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
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {/* Unified error summary — shown after a failed Next/Publish attempt */}
              {Object.keys(errors).length > 0 && !isDone && (
                <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-[10px]">
                  <p className="text-[12px] font-semibold text-red-700 mb-1.5">
                    {t(
                      'addLightweightProduct.errors.formHasErrors',
                      'Please fix the following errors:'
                    )}
                  </p>
                  <ul className="space-y-0.5">
                    {Object.values(errors).map((msg, i) => (
                      <li
                        key={i}
                        className="text-[12px] text-red-600 flex items-start gap-1.5"
                      >
                        <span className="mt-1 w-1 h-1 rounded-full bg-red-500 flex-shrink-0" />
                        {msg}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentStep}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.15 }}
                >
                  {currentStep === 0 && (
                    <HopPipelineEditor
                      pipelineList={pipelineList}
                      onChange={(pipelineData) =>
                        handleInputChange('pipelineData', {
                          ...formData.pipelineData,
                          ...pipelineData,
                        })
                      }
                      errors={{
                        ...errors,
                        ...(pipelineNameHasError && !errors.pipeline
                          ? {
                              pipeline: t(
                                'pipeline.validation.pipelineAlreadyExists'
                              ),
                            }
                          : {}),
                      }}
                      isPipelineNameChecking={isPipelineNameChecking}
                      initialPipelineName={formData.pipelineData.name}
                    />
                  )}

                  {currentStep === 1 && (
                    <MinimalContractForm
                      contractData={formData.contractData}
                      onChange={(contractData) =>
                        handleInputChange('contractData', contractData)
                      }
                      errors={{
                        ...errors,
                        ...(contractNameHasError &&
                        contractNameCheck &&
                        !errors.contractName
                          ? {
                              contractName: t(
                                'addLightweightProduct.errors.contractNameAlreadyExists'
                              ),
                            }
                          : {}),
                      }}
                      isContractNameChecking={isContractNameChecking}
                      existingContractId={
                        selectedExistingContractId ?? undefined
                      }
                      onSelectExistingContract={setSelectedExistingContractId}
                    />
                  )}

                  {currentStep === 2 && (
                    <MinimalProductForm
                      formData={formData as any}
                      handleInputChange={handleInputChange}
                      errors={{
                        ...errors,
                        ...(nameHasError && nameCheck && !errors.name
                          ? {
                              name: t(
                                'addLightweightProduct.errors.nameAlreadyExists'
                              ),
                            }
                          : {}),
                      }}
                      domains={domainsData || []}
                      isNameChecking={isNameChecking}
                      teamName={formData.teamData.name}
                      isTeamsBusy={isTeamsBusy}
                      teamsError={!!teamsError}
                      onRetryTeam={refetchTeams}
                    />
                  )}

                  {/* Success screen */}
                  {currentStep === 3 && (
                    <div className="py-8 flex flex-col items-center text-center">
                      <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                        <Check className="w-8 h-8 text-primary" />
                      </div>
                      <h3 className="text-[18px] font-semibold text-[#0B0B0B] mb-2">
                        {t('addLightweightProduct.confirmStepTitle')}
                      </h3>
                      <p className="text-[13px] text-[#717171] mb-6 max-w-sm">
                        {t('addLightweightProduct.confirmStepMessage')}
                      </p>

                      <div className="w-full max-w-md grid grid-cols-2 gap-3 mb-6 text-left">
                        {[
                          {
                            label: t(
                              'addLightweightProduct.labels.productName'
                            ),
                            value: formData.name,
                          },
                          {
                            label: t(
                              'addLightweightProduct.labels.pipelineName'
                            ),
                            value: formData.pipelineData?.name,
                          },
                          {
                            label: t(
                              'addLightweightProduct.labels.contractName'
                            ),
                            value: formData.contractData?.name,
                          },
                          {
                            label: t(
                              'addLightweightProduct.labels.scheduleInterval'
                            ),
                            value: formData.scheduleInterval,
                          },
                        ].map(({ label, value }) => (
                          <div
                            key={label}
                            className="px-3 py-2.5 bg-primary/5 rounded-[8px] border border-primary/10"
                          >
                            <p className="text-[11px] text-[#717171] mb-0.5">
                              {label}
                            </p>
                            <p className="text-[13px] font-medium text-[#0B0B0B] truncate">
                              {value || '—'}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          onClick={handleOnClose}
                          className="px-4 py-2 text-[13px] font-medium text-[#717171] bg-white border border-[#EBE6E8] rounded-[8px] hover:border-[#0B0B0B]/20 transition-colors"
                          data-testid="wizard-close"
                        >
                          {t('common.close')}
                        </button>
                        {supersetRootUrl && (
                          <a
                            href={supersetRootUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium bg-primary text-white rounded-[8px] hover:bg-primary-hover transition-colors"
                            data-testid="wizard-open-superset"
                          >
                            {t('addLightweightProduct.openInSupersetButton')}
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer */}
            {!isDone && (
              <div className="flex items-center justify-between px-6 py-4 border-t border-[#EBE6E8] bg-[#FAFAFA]">
                <div>
                  {currentStep > 0 && (
                    <button
                      type="button"
                      onClick={() => setCurrentStep((s) => s - 1)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-medium text-[#717171] hover:text-[#0B0B0B] transition-colors"
                      data-testid="wizard-prev"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      {t('createProduct.prev')}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOnClose}
                    className="px-4 py-2 text-[13px] font-medium text-[#717171] bg-white border border-[#EBE6E8] rounded-[8px] hover:border-[#0B0B0B]/20 transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                  {currentStep < 2 ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-medium rounded-[8px] transition-colors bg-primary text-white hover:bg-primary-hover"
                      data-testid="wizard-next"
                    >
                      {t('dataProduct.add.nextButton')}
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={isSubmitting || isNameChecking}
                      className={`inline-flex items-center gap-1.5 px-5 py-2 text-[13px] font-medium rounded-[8px] transition-colors ${
                        !isSubmitting && !isNameChecking
                          ? 'bg-primary text-white hover:bg-primary-hover'
                          : 'bg-[#EBE6E8] text-[#717171] cursor-not-allowed'
                      }`}
                      data-testid="wizard-publish"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {t('addLightweightProduct.publishing')}
                        </>
                      ) : isNameChecking ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {t('common.checking', 'Checking...')}
                        </>
                      ) : (
                        <>
                          <Zap className="w-4 h-4" />
                          {t('addLightweightProduct.publish')}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default AddLightweightProduct;
