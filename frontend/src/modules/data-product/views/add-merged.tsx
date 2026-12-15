import React, { useState, useEffect, useMemo } from 'react';
import { FileText, ClipboardList, Check, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import {
  useCheckDataProductNameQuery,
  useCreateLightweightDataProductMutation,
  useUpdateDataProductMutation,
  useListDomainsQuery,
} from '../data-product';
import { AllModuleGate } from '@/common/components/ui/ModuleGate';
import type { Description, Team } from '../interface';
import {
  useCreateDataContractMutation,
  useCheckDataContractNameQuery,
} from '@/modules/data-contract/data-contract';
import {
  useMergePipelineMutation,
  useDeletePipelineMutation,
  useUpdatePipelineMutation,
} from '@/modules/pipeline/pipeline';
import type { TransformedDataContract } from '@/modules/data-contract/interface';
import { useDebounce } from 'use-debounce';
import { useGetCurrentUserTeamsQuery } from '@modules/user/user';
import { useCreateProcessMutation } from '@/modules/process/process';

import MergeStep from './lightweight/MergeStep';
import WireStep from './lightweight/WireStep';
import MinimalContractForm from './lightweight/MinimalContractForm';
import MinimalProductForm from './lightweight/MinimalProductForm';
import PublicOnCreateConfirmation from '../components/PublicOnCreateConfirmation';
import { DEFAULT_NEW_ACCESS_TYPE, parseAccessType } from '../utils/access-type';
import {
  isAlreadyMergedUnderThisName,
  resolveOrphanedPipelineName,
  pipelineReferenceIsStale,
} from '../utils/merge-wizard';

/** Same glyph as the "Merge" toolbar button on the list page, for continuity. */
const MergeIcon = ({ className }: { className?: string }) => (
  <svg
    className={className}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={2}
      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
    />
  </svg>
);

interface AddMergedProductProps {
  isOpen: boolean;
  onClose: () => void;
  selectedProducts: Array<{ id: string; name: string }>;
  onCreationSuccess?: () => void;
}

/** The wizard's steps, written in the language the person chose. */
const buildSteps = (t: (key: string) => string): EntityModalStep[] => [
  {
    label: t('dataProductMerge.steps.merge.label'),
    icon: MergeIcon as any,
    title: t('dataProductMerge.steps.merge.title'),
    subtitle: t('dataProductMerge.steps.merge.subtitle'),
  },
  {
    label: t('dataProductMerge.steps.wire.label'),
    icon: ExternalLink,
    title: t('dataProductMerge.steps.wire.title'),
    subtitle: t('dataProductMerge.steps.wire.subtitle'),
  },
  {
    label: t('dataProductMerge.steps.contract.label'),
    icon: FileText,
    title: t('dataProductMerge.steps.contract.title'),
    subtitle: t('dataProductMerge.steps.contract.subtitle'),
  },
  {
    label: t('dataProductMerge.steps.details.label'),
    icon: ClipboardList,
    title: t('dataProductMerge.steps.details.title'),
    subtitle: t('dataProductMerge.steps.details.subtitle'),
  },
];

/**
 * Merge → Contract → Details, in one wizard — same shell and last two steps
 * as AddLightweightProduct (SPEED-616), but step 1 merges the pre-selected
 * data products into a pipeline instead of opening the Hop editor. By the
 * time step 2 opens, the merge already succeeded and the pipeline is real,
 * so submission reuses the lightweight flow's own creation call unchanged
 * (it only ever needed the pipeline's *name*).
 */
const AddMergedProduct: React.FC<AddMergedProductProps> = ({
  isOpen,
  onClose,
  selectedProducts,
  onCreationSuccess,
}) => {
  const { t } = useTranslation();
  const steps = useMemo(() => buildSteps(t), [t]);
  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [createLightweightDataProduct] =
    useCreateLightweightDataProductMutation();
  const [updateDataProduct] = useUpdateDataProductMutation();
  const [mergePipeline, { isLoading: isMerging }] = useMergePipelineMutation();
  const [deletePipeline] = useDeletePipelineMutation();
  // Owned here rather than inside WireStep so the exact same check can be
  // re-run from handleNext immediately before leaving the step, not just
  // from the step's own button (see runWireCheck / SPEED-1147 review,
  // zbidi/#1220).
  const [updatePipeline, { isLoading: isCheckingWire }] =
    useUpdatePipelineMutation();
  const [wireCheckText, setWireCheckText] = useState<string | null>(null);
  const [hasCheckedWire, setHasCheckedWire] = useState(false);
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
  const [createProcess] = useCreateProcessMutation();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [createdContractId, setCreatedContractId] = useState<string | null>(
    null
  );
  const [selectedExistingContractId, setSelectedExistingContractId] = useState<
    string | null
  >(null);
  // Same reasoning as createdContractId: if createProcess fails after the
  // data product was already created, a retry must reuse that id instead of
  // calling createLightweightDataProduct again (SPEED-1118 review, zbidi/#1184).
  const [createdDataProductId, setCreatedDataProductId] = useState<
    string | null
  >(null);
  // Which pipeline the created product's own data_pipeline field was last
  // set to. A retry after createProcess fails can be preceded by a trip
  // back to the Merge step to rename and re-merge — formData.pipelineData.name
  // moves on immediately, but the product record created earlier still
  // references whatever pipeline was current at that first submission. If
  // the two ever disagree, the product is patched back in sync before
  // retrying createProcess, or it would end up fed by a different pipeline
  // than createProcess is about to build a schedule against (SPEED-1147
  // review, zbidi/#1220 follow-up).
  const [createdDataProductPipelineName, setCreatedDataProductPipelineName] =
    useState<string | null>(null);
  // The name of the pipeline the wizard actually merged and saved — set
  // only on a successful merge, and never touched by later edits to the
  // name field (unlike formData.pipelineData.name/saved, which a rename
  // overwrites immediately). Without this, a rename has already lost the
  // old pipeline's name by the time handleMergeNext runs, so the orphan
  // cleanup never had anything to delete (SPEED-1147).
  const [savedPipelineName, setSavedPipelineName] = useState<string | null>(
    null
  );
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
    pipelineData: {
      name: '',
      path: '',
      saved: false,
      isNew: false,
      wired: false,
    },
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

  // Auto-select the caller's own team silently — same as the lightweight flow.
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
    setSelectedExistingContractId(null);
    setCreatedDataProductId(null);
    setCreatedDataProductPipelineName(null);
    setSavedPipelineName(null);
    setSupersetRootUrl(null);
    setIsDone(false);
    onClose();
  };

  const validateContractStep = () => {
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

  const validateDetailsStep = () => {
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

  // There used to be a "reset wired on every arrival at the Wire step"
  // effect here, so a stale success from an earlier visit couldn't be
  // trusted. That's no longer what makes this safe: both handleNext (when
  // Next advances off the Wire step) and handleSubmit (right before
  // Publish, so a step-header jump that skips Next can't skip this too —
  // zbidi/#1220) now always call runWireCheck live, never the stored flag,
  // before either one lets the wizard move on. A reset-on-arrival effect
  // here would actively fight that: handleSubmit sets hasCheckedWire and
  // wireCheckText to describe a check it just ran, then calls
  // setCurrentStep(1) to show the failure on the step that failed it — an
  // effect keyed on arriving at step 1 would immediately wipe that same
  // result, landing the admin on the Wire step with no explanation at all.

  const isStepValid = (step: number): boolean => {
    switch (step) {
      case 0:
        return (
          formData.pipelineData.saved ||
          (!!formData.pipelineData.name.trim() && !isMerging)
        );
      case 1:
        return formData.pipelineData.wired === true;
      case 2:
        return selectedExistingContractId
          ? true
          : !!formData.contractData.name &&
              !contractNameHasError &&
              !isContractNameChecking &&
              !!formData.contractData.description?.purpose?.trim() &&
              !!formData.contractData.description?.limitations?.trim() &&
              !!formData.contractData.description?.usage?.trim() &&
              formData.contractData.schema.length > 0;
      case 3:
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

  // Runs the same check WireStep's own "Check Now" button does, and is the
  // single source of truth `formData.pipelineData.wired` is ever set from.
  // Called both from that button (via WireStep's onCheck prop) and from
  // handleNext below immediately before leaving the step, so leaving always
  // reflects the pipeline's current state rather than whatever the last
  // click happened to leave behind (SPEED-1147 review, zbidi/#1220).
  const runWireCheck = async (): Promise<boolean> => {
    try {
      const result = await updatePipeline({
        name: formData.pipelineData.name,
      }).unwrap();
      const wired = result.check_status === 'success';
      setHasCheckedWire(true);
      setWireCheckText(result.check_text ?? null);
      setFormData((prev) => ({
        ...prev,
        pipelineData: { ...prev.pipelineData, wired },
      }));
      return wired;
    } catch {
      setHasCheckedWire(true);
      setWireCheckText(null);
      setFormData((prev) => ({
        ...prev,
        pipelineData: { ...prev.pipelineData, wired: false },
      }));
      return false;
    }
  };

  const handleMergeNext = async () => {
    setFormError('');
    const name = formData.pipelineData.name.trim();
    if (!name) {
      setErrors({ pipeline: t('dataProductMerge.errors.pipelineRequired') });
      return;
    }
    if (!permittedCharactersRegex.test(name)) {
      setErrors({ pipeline: t('dataProductMerge.errors.invalidCharacters') });
      return;
    }
    // Already merged this exact name (e.g. the user stepped back after a
    // successful merge and hit Merge again) — re-POSTing would 409 for the
    // pipeline it just created. Just move on, same as the Contract step
    // skips re-creating an already-created contract.
    if (isAlreadyMergedUnderThisName(savedPipelineName, name)) {
      setErrors({});
      setCurrentStep(1);
      return;
    }
    // If a previous merge under a different name already succeeded, that
    // pipeline is about to become orphaned — nothing else will ever
    // reference it once this one replaces it in formData. Clean it up
    // instead of leaving it behind (SPEED-1118 review, zbidi/#1184). Reading
    // savedPipelineName rather than formData.pipelineData.name/saved is
    // what makes this reachable after a rename — the field itself already
    // holds the new name by the time this runs (SPEED-1147). Passing
    // createdDataProductId guards the case a rename reaches after the
    // product was already created (createProcess failed right after
    // createLightweightDataProduct succeeded, leaving the wizard unlocked)
    // — that product's data_pipeline already references savedPipelineName,
    // so it is never safe to delete once a product actually exists
    // (SPEED-1147 review, zbidi/#1220).
    const orphanedPipelineName = resolveOrphanedPipelineName(
      savedPipelineName,
      name,
      createdDataProductId
    );
    try {
      const response = await mergePipeline({
        name,
        dataProducts: selectedProducts.map((p) => ({
          name: p.name,
        })),
      });
      if (
        'error' in response &&
        'status' in response.error &&
        response.error.status === 409
      ) {
        const existingName = (
          response.error.data as { existing_name?: string } | undefined
        )?.existing_name;
        const message = existingName
          ? t('dataProductMerge.errors.alreadyExistsNamed', {
              name: existingName,
            })
          : t('dataProductMerge.errors.alreadyExists', {
              defaultValue: `Pipeline "${name}" already exists`,
            });
        setErrors({ pipeline: message });
        return;
      }
      if ('data' in response && response.data.status === 'Success') {
        setFormData((prev) => ({
          ...prev,
          pipelineData: {
            name,
            path: '',
            saved: true,
            isNew: false,
            wired: false,
          },
        }));
        setSavedPipelineName(name);
        // A rename-and-remerge produces a different pipeline than whatever
        // hasCheckedWire/wireCheckText last described — clear those too, or
        // the Wire step could briefly show a check result for a pipeline
        // that no longer exists under this name.
        setHasCheckedWire(false);
        setWireCheckText(null);
        setErrors({});
        setCurrentStep(1);
        if (orphanedPipelineName) {
          try {
            await deletePipeline({
              name: orphanedPipelineName,
              dags: [],
            }).unwrap();
          } catch {
            // Best-effort cleanup — the new pipeline is already the one in
            // use, so a failed delete here just leaves an unused pipeline
            // behind rather than breaking the flow.
          }
        }
      } else {
        const message = t('dataProductMerge.errors.mergeFailed');
        setErrors({ pipeline: message });
      }
    } catch (error: any) {
      setFormError(
        error?.data?.message ||
          error?.message ||
          t('dataProductMerge.errors.mergeFailed')
      );
    }
  };

  const handleNext = async () => {
    if (currentStep === 0) {
      handleMergeNext();
    } else if (currentStep === 1) {
      // isStepValid(1) only keeps this button disabled until SOME check has
      // passed since the step was entered — it does not prove the pipeline
      // is still wired at this exact moment (the user may have disconnected
      // it after that check without ever leaving the step). Re-running the
      // check live, right here, is what actually closes that gap: a stale
      // `wired: true` from earlier in this same visit no longer lets the
      // wizard move on by itself (SPEED-1147 review, zbidi/#1220).
      const stillWired = await runWireCheck();
      if (!stillWired) return;
      setCurrentStep(2);
    } else if (currentStep === 2) {
      if (!validateContractStep()) return;
      setCurrentStep(3);
    }
  };

  const handleSubmit = async () => {
    setFormError('');
    if (!validateDetailsStep()) return;
    // Set before the wire re-check below (not after it), so isSubmitDisabled
    // (which already includes isSubmitting) closes the Publish button the
    // instant this click is handled — otherwise a second click landing
    // during the awaited check, before isSubmitting ever flips true, starts
    // a second concurrent submission and can create the product twice
    // (SPEED-1147 review, zbidi/#1220 — the await below is what opened this
    // gap; it didn't exist when isSubmitting was the very first statement).
    setIsSubmitting(true);
    // handleNext's live re-check (above) only runs when Next is what moved
    // the wizard off the Wire step. The step headers can also jump straight
    // to Details via onStepClick (setCurrentStep directly), which skips
    // that entirely: check, disconnect and save without leaving the step,
    // jump to Details through its header instead of Next, publish — the
    // stored `wired` is still stale true the whole way. Re-verifying live
    // here too is what actually closes every path to Publish rather than
    // just the one that goes through Next (SPEED-1147 review, zbidi/#1220).
    const stillWired = await runWireCheck();
    if (!stillWired) {
      setCurrentStep(1);
      setIsSubmitting(false);
      return;
    }
    try {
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

      let createdId = createdDataProductId;
      if (!createdId) {
        const creation =
          await createLightweightDataProduct(payloadBody).unwrap();
        createdId = creation?.data_product?.id;
        if (!createdId)
          throw new Error('Failed to retrieve created data product id');
        setCreatedDataProductId(createdId);
        setCreatedDataProductPipelineName(formData.pipelineData.name);
        setSupersetRootUrl(creation?.superset_root_url ?? null);
      } else if (
        pipelineReferenceIsStale(
          createdDataProductPipelineName,
          formData.pipelineData.name
        )
      ) {
        // This is a retry after createProcess failed on an earlier attempt
        // (the product itself already exists), and the pipeline has since
        // been renamed and re-merged back on the Merge step. The product's
        // own data_pipeline still references the old name — sync it now,
        // before createProcess below builds a schedule against whatever
        // pipeline formData currently points at, or the two would disagree
        // about which pipeline actually feeds this product (SPEED-1147
        // review, zbidi/#1220 follow-up). Only data_pipeline is sent (the
        // update endpoint accepts a partial body) — this is pipeline
        // cleanup, not a general re-submission of every Details field, and
        // sending the rest would silently re-apply whatever formData
        // currently holds even where it's untested against this path
        // (SPEED-1147 review, zbidi/#1220 second follow-up).
        await updateDataProduct({
          id: createdId,
          data: { data_pipeline: formData.pipelineData.name },
        }).unwrap();
        setCreatedDataProductPipelineName(formData.pipelineData.name);
      }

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
    if (!validateDetailsStep()) return;
    setConfirmPublic(true);
  };

  return (
    <>
      <EntityModal
        isOpen={isOpen}
        onClose={handleOnClose}
        title={t('dataProductMerge.wizardTitle', 'Merge Data Products')}
        steps={steps}
        currentStep={isDone ? steps.length : currentStep}
        visitedSteps={visitedSteps}
        isStepValid={isStepValid}
        onStepClick={isDone ? () => {} : setCurrentStep}
        onPrevious={() => setCurrentStep((s) => s - 1)}
        onNext={handleNext}
        onSubmit={handlePublish}
        previousLabel={t('createProduct.prev')}
        nextLabel={
          currentStep === 0
            ? isMerging
              ? t('mergeDataProductModal.merging')
              : t('mergeDataProductModal.merge')
            : t('dataProduct.add.nextButton')
        }
        submitLabel={
          isSubmitting
            ? t('addLightweightProduct.publishing')
            : t('addLightweightProduct.publish')
        }
        cancelLabel={t('common.cancel')}
        isSubmitDisabled={
          !isStepValid(1) || !isStepValid(3) || isSubmitting || isNameChecking
        }
        isSubmitting={isSubmitting}
        hideFooter={isDone}
        error={formError}
        data-testid="merged-add-panel"
        closeTestId="merged-add-close"
        prevTestId="wizard-prev"
        nextTestId="wizard-next"
        cancelTestId="wizard-cancel"
        submitTestId="wizard-publish"
      >
        <div>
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
            <MergeStep
              selectedProducts={selectedProducts}
              pipelineName={formData.pipelineData.name}
              onPipelineNameChange={(name) =>
                handleInputChange('pipelineData', {
                  ...formData.pipelineData,
                  name,
                  saved: false,
                  // A previous wire check was for the old pipeline (or none
                  // yet) — never carry it over to a name that hasn't been
                  // merged, let alone wired, under this identity.
                  wired: false,
                })
              }
              isMerging={isMerging}
              errors={errors}
            />
          )}

          {currentStep === 1 && !isDone && (
            <WireStep
              pipelineName={formData.pipelineData.name}
              isWired={formData.pipelineData.wired}
              isChecking={isCheckingWire}
              hasChecked={hasCheckedWire}
              checkText={wireCheckText}
              onCheck={runWireCheck}
            />
          )}

          {currentStep === 2 && !isDone && (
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

          {currentStep === 3 && !isDone && (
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
                <button
                  onClick={handleOnClose}
                  className="px-4 py-2 text-[13px] font-medium text-muted bg-white border border-hairline rounded-[8px] hover:border-ink/20 transition-colors"
                  data-testid="wizard-close"
                >
                  {t('common.close')}
                </button>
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

export default AddMergedProduct;
