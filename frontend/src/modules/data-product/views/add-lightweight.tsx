import React, { useState, useEffect, useMemo } from 'react';
import {
  Workflow,
  FileText,
  ClipboardList,
  Check,
  ExternalLink,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import {
  useCheckDataProductNameQuery,
  useCreateLightweightDataProductMutation,
  useListDomainsQuery,
} from '../data-product';
import { AllModuleGate } from '@/common/components/ui/ModuleGate';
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
import PublicOnCreateConfirmation from '../components/PublicOnCreateConfirmation';
import { DEFAULT_NEW_ACCESS_TYPE, parseAccessType } from '../utils/access-type';
import Button from '@/common/components/ui/Button';

interface AddLightweightProductProps {
  isOpen: boolean;
  onClose: () => void;
  pipelineList: PaginatedResponse<PipelineData> | undefined;
  onCreationSuccess?: () => void;
}

/** The wizard's steps, written in the language the person chose. */
const buildSteps = (t: (key: string) => string): EntityModalStep[] => [
  {
    label: t('addLightweightProduct.steps.pipeline.label'),
    icon: Workflow,
    title: t('addLightweightProduct.steps.pipeline.title'),
    subtitle: t('addLightweightProduct.steps.pipeline.subtitle'),
  },
  {
    label: t('addLightweightProduct.steps.contract.label'),
    icon: FileText,
    title: t('addLightweightProduct.steps.contract.title'),
    subtitle: t('addLightweightProduct.steps.contract.subtitle'),
  },
  {
    label: t('addLightweightProduct.steps.details.label'),
    icon: ClipboardList,
    title: t('addLightweightProduct.steps.details.title'),
    subtitle: t('addLightweightProduct.steps.details.subtitle'),
  },
];

const AddLightweightProduct: React.FC<AddLightweightProductProps> = ({
  isOpen,
  onClose,
  pipelineList,
  onCreationSuccess,
}) => {
  const { t } = useTranslation();
  const steps = useMemo(() => buildSteps(t), [t]);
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
  const [formError, setFormError] = useState('');
  const [createdContractId, setCreatedContractId] = useState<string | null>(
    null
  );
  const [pipelineCreated, setPipelineCreated] = useState(false);
  const [selectedExistingContractId, setSelectedExistingContractId] = useState<
    string | null
  >(null);
  const [supersetRootUrl, setSupersetRootUrl] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const [confirmPublic, setConfirmPublic] = useState(false);

  const initialState = {
    name: '',
    description: { purpose: '', limitations: '', usage: '' } as Description,
    teamData: { id: '', name: '' } as Team,
    organization: '',
    tags: [] as string[],
    domain: '',
    access_type: DEFAULT_NEW_ACCESS_TYPE as string,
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
    setFormError('');
    setCreatedContractId(null);
    setPipelineCreated(false);
    setSelectedExistingContractId(null);
    setSupersetRootUrl(null);
    setIsDone(false);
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
    setFormError('');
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
        data_contract_id: contractIdToUse,
        input_ports: {},
        consumers: 'default_consumer',
        access_type:
          parseAccessType(formData.access_type) ?? DEFAULT_NEW_ACCESS_TYPE,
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
        setFormError(
          procErr?.data?.message ||
            procErr?.data?.detail ||
            procErr?.message ||
            t('addLightweightProduct.errors.processError')
        );
        return;
      }

      setSupersetRootUrl(creation?.superset_root_url ?? null);
      if (onCreationSuccess) onCreationSuccess();
      setIsDone(true);
    } catch (error: any) {
      setFormError(
        error?.data?.message ||
          error?.data?.detail ||
          error?.message ||
          t('addLightweightProduct.error')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // A product that would be created as public asks first: that cannot be
  // undone. The form is checked before asking, so the question only comes
  // when the product would really be created.
  const handlePublish = () => {
    if (formData.access_type !== 'public') {
      handleSubmit();
      return;
    }
    setFormError('');
    if (!validateStep2()) return;
    setConfirmPublic(true);
  };

  return (
    <>
      <EntityModal
        isOpen={isOpen}
        onClose={handleOnClose}
        title={t('addLightweightProduct.title')}
        steps={steps}
        currentStep={isDone ? steps.length : currentStep}
        visitedSteps={visitedSteps}
        isStepValid={isStepValid}
        onStepClick={isDone ? () => {} : setCurrentStep}
        onPrevious={() => setCurrentStep((s) => s - 1)}
        onNext={handleNext}
        onSubmit={handlePublish}
        previousLabel={t('createProduct.prev')}
        nextLabel={t('buttons.next')}
        submitLabel={
          isSubmitting
            ? t('addLightweightProduct.publishing')
            : t('addLightweightProduct.publish')
        }
        cancelLabel={t('buttons.cancel')}
        isSubmitDisabled={!isStepValid(2) || isSubmitting || isNameChecking}
        isSubmitting={isSubmitting}
        hideFooter={isDone}
        error={formError}
        data-testid="lw-add-panel"
        closeTestId="lw-add-close"
        prevTestId="wizard-prev"
        nextTestId="wizard-next"
        cancelTestId="wizard-cancel"
        submitTestId="wizard-publish"
      >
        <div>
          {/* Unified error summary */}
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

          {currentStep === 0 && !isDone && (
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
                      pipeline: t('pipeline.validation.pipelineAlreadyExists'),
                    }
                  : {}),
              }}
              isPipelineNameChecking={isPipelineNameChecking}
              initialPipelineName={formData.pipelineData.name}
            />
          )}

          {currentStep === 1 && !isDone && (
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
              existingContractId={selectedExistingContractId ?? undefined}
              onSelectExistingContract={setSelectedExistingContractId}
            />
          )}

          {currentStep === 2 && !isDone && (
            <MinimalProductForm
              formData={formData as any}
              handleInputChange={handleInputChange}
              errors={{
                ...errors,
                ...(nameHasError && nameCheck && !errors.name
                  ? {
                      name: t('addLightweightProduct.errors.nameAlreadyExists'),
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
          {isDone && (
            <div className="py-8 flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Check className="w-8 h-8 text-primary" />
              </div>
              <h3 className="text-[18px] font-semibold text-ink mb-2">
                {t('addLightweightProduct.confirmStepTitle')}
              </h3>
              <p className="text-[13px] text-muted mb-6 max-w-sm">
                {t('addLightweightProduct.confirmStepMessage')}
              </p>

              <div className="w-full max-w-md grid grid-cols-2 gap-3 mb-6 text-left">
                {[
                  {
                    label: t('addLightweightProduct.labels.productName'),
                    value: formData.name,
                  },
                  {
                    label: t('addLightweightProduct.labels.pipelineName'),
                    value: formData.pipelineData?.name,
                  },
                  {
                    label: t('addLightweightProduct.labels.contractName'),
                    value: formData.contractData?.name,
                  },
                  {
                    label: t('addLightweightProduct.labels.scheduleInterval'),
                    value: formData.scheduleInterval,
                  },
                ].map(({ label, value }) => (
                  <div
                    key={label}
                    className="px-3 py-2.5 bg-primary/5 rounded-[8px] border border-primary/10"
                  >
                    <p className="text-[11px] text-muted mb-0.5">{label}</p>
                    <p className="text-[13px] font-medium text-ink truncate">
                      {value || '—'}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <Button
                  variant="neutral"
                  onClick={handleOnClose}
                  data-testid="wizard-close"
                >
                  {t('buttons.close')}
                </Button>
                {supersetRootUrl && (
                  <AllModuleGate modules={['dashboards', 'charts']}>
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
                  </AllModuleGate>
                )}
              </div>
            </div>
          )}
        </div>
      </EntityModal>
      {confirmPublic && (
        <PublicOnCreateConfirmation
          name={formData.name}
          onConfirm={() => {
            setConfirmPublic(false);
            handleSubmit();
          }}
          onClose={() => setConfirmPublic(false)}
        />
      )}
    </>
  );
};

export default AddLightweightProduct;
