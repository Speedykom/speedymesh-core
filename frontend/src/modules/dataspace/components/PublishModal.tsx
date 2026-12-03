import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useFormDraft } from '@/common/hooks/use-form-draft';
import { DraftBanner } from '@/common/components/ui/DraftBanner';
import {
  Check,
  Package,
  Shield,
  Globe,
  Users,
  CheckCircle2,
  Database,
  FileText,
  Settings2,
} from 'lucide-react';
import Button from '@/common/components/ui/Button';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { useCurrentUserId } from '../hooks';
import { CREATE_PRODUCT_TO_SHARE_HREF } from '../share-return';
import {
  useCreatePublicationMutation,
  useDeletePublicationMutation,
  useListDataspacesQuery,
  useListPublishableProductsQuery,
  useSubmitPublicationMutation,
  useUpdatePublicationMutation,
  type ApiPublicationInput,
  type ApiPublishableProduct,
} from '../dataspace-api';
import { publicationStatusFromApi, rulesToApi } from '../publication-mappers';
import {
  classifyPublicationError,
  isOpenPublicationStatus,
  publicationErrorMessageKey,
} from '../publications';
import { POLICY_PRESETS } from '../policy-presets';
import type {
  CustomPolicyRule,
  PolicyTemplate,
  SharedPublication,
} from '../interface';
import { POLICY_CLAUSE_STYLE, describeRule } from '../policy-utils';
import { PUBLICATION_STATUS_BADGE } from '../status';
import PolicyRuleBuilder from './PolicyRuleBuilder';
import CardButton from '@/common/components/ui/CardButton';
import Switch from '@/common/components/ui/Switch';

// The single "Share a data product" wizard, used by My shares, the
// publication detail (edit, republish) and the Overview. It drafts through
// publications/ and submits through publications/{id}/submit/; nothing is
// kept on the screen only.

const DESCRIPTION_MAX_LENGTH = 2000;

function getPublishSteps(t: (key: string) => string): EntityModalStep[] {
  return [
    {
      label: t('dataspace.publishModal.stepProductLabel'),
      icon: Package,
      title: t('dataspace.publishModal.stepProductTitle'),
      subtitle: t('dataspace.publishModal.stepProductSubtitle'),
    },
    {
      label: t('dataspace.publishModal.stepDataspaceLabel'),
      icon: Globe,
      title: t('dataspace.publishModal.stepDataspaceTitle'),
      subtitle: t('dataspace.publishModal.stepDataspaceSubtitle'),
    },
    {
      label: t('dataspace.publishModal.stepRulesLabel'),
      icon: Shield,
      title: t('dataspace.publishModal.stepRulesTitle'),
      subtitle: t('dataspace.publishModal.stepRulesSubtitle'),
    },
    {
      label: t('dataspace.publishModal.stepReachLabel'),
      icon: Users,
      title: t('dataspace.publishModal.stepReachTitle'),
      subtitle: t('dataspace.publishModal.stepReachSubtitle'),
    },
  ];
}

function PolicyPreview({ policy }: { policy: PolicyTemplate }) {
  const { t } = useTranslation();
  return (
    <div className="bg-gray-50 rounded-[12px] border border-[#e5e7eb] p-4">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
          <Shield className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[#111827]">{policy.name}</p>
          <p className="text-xs text-[#6b7280] mt-0.5">{policy.summary}</p>
          <ul className="mt-3 space-y-1.5">
            {policy.clauses.map((c, i) => {
              const { icon: Icon, cls, labelKey } = POLICY_CLAUSE_STYLE[c.type];
              return (
                <li
                  key={i}
                  className="flex items-start gap-2 text-sm text-[#374151]"
                >
                  <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`} />
                  <span>
                    <span className={`font-medium ${cls}`}>{t(labelKey)}</span>{' '}
                    {describeRule(c, t)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

// The publication this product already has in that dataspace and that still
// holds it (a draft, under review or live), other than the wizard's own.
// A second one answers 409, so the wizard says so before anyone tries.
function openPublicationIn(
  product: ApiPublishableProduct | undefined,
  dataspaceId: string,
  editingId: number | undefined
) {
  return product?.publications.find(
    (p) =>
      p.dataspace_id === dataspaceId &&
      p.id !== editingId &&
      isOpenPublicationStatus(p.status)
  );
}

type Outcome = 'submitted' | 'drafted' | 'saved';

export default function PublishModal({
  isOpen,
  onClose,
  preselectedDataProductId,
  publication,
  onSaved,
}: {
  isOpen: boolean;
  onClose: () => void;
  preselectedDataProductId?: string;
  // Edit this publication (a draft, or one sent back for changes) instead of
  // drafting a new one. Its product can't change.
  publication?: SharedPublication;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const editing = publication !== undefined;
  // The wizard only opens behind the dataspace_user gate, which waits for the
  // same /myrealmrole/ answer that carries this ID, so it is known by now.
  const currentUserId = useCurrentUserId() ?? '';

  // Asked again each time it opens: the person may have just created a
  // product on the data products page, which this cache doesn't hear about.
  const products = useListPublishableProductsQuery(undefined, {
    skip: !isOpen,
    refetchOnMountOrArgChange: true,
  });
  const dataspaces = useListDataspacesQuery(undefined, { skip: !isOpen });
  const [createPublication] = useCreatePublicationMutation();
  const [updatePublication] = useUpdatePublicationMutation();
  const [deletePublication] = useDeletePublicationMutation();
  const [submitPublication] = useSubmitPublicationMutation();

  const initialProduct = publication?.dataProductId ?? preselectedDataProductId;
  // A publication opened for editing starts from its own rules, as custom
  // rules: they may have been edited since a template filled them in.
  const initial = () => ({
    dataProductId: initialProduct,
    dataspaceId: publication?.dataspaceId,
    policyId: undefined as string | undefined,
    policyMode: (editing ? 'custom' : 'template') as 'template' | 'custom',
    customRules: publication?.rules ?? [],
    manualReview: publication?.manualReviewRequired ?? false,
    description: publication?.description ?? '',
  });

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [dataProductId, setDataProductId] = useState(initial().dataProductId);
  const [dataspaceId, setDataspaceId] = useState(initial().dataspaceId);
  const [policyId, setPolicyId] = useState(initial().policyId);
  const [policyMode, setPolicyMode] = useState(initial().policyMode);
  const [customRules, setCustomRules] = useState<CustomPolicyRule[]>(
    initial().customRules
  );
  // Seed values only, for PolicyRuleBuilder: what editSelectedAsCustom
  // pre-fills a fresh instance with (keyed by editingTemplateId).
  const [editingTemplateId, setEditingTemplateId] = useState<
    string | undefined
  >(undefined);
  const [manualReview, setManualReview] = useState(initial().manualReview);
  const [description, setDescription] = useState(initial().description);
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A draft this wizard already created, and the product it is for: trying
  // again updates and submits it rather than creating a second one (which
  // would answer 409). A draft's product can't change, so if the person picked
  // another product since, that draft is deleted and a new one created.
  const [created, setCreated] = useState<
    { id: number; dataProductId: string } | undefined
  >(undefined);
  const createdId = created?.id;

  // Each time it opens on a publication, it starts from that publication as
  // it now stands.
  useEffect(() => {
    if (!isOpen || !editing) return;
    const start = initial();
    setDataProductId(start.dataProductId);
    setDataspaceId(start.dataspaceId);
    setPolicyId(start.policyId);
    setPolicyMode(start.policyMode);
    setCustomRules(start.customRules);
    setManualReview(start.manualReview);
    setDescription(start.description);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editing]);

  // Only a new publication's progress is kept between visits; an edit always
  // starts from what the server has.
  type PublishDraft = {
    dataProductId?: string;
    dataspaceId?: string;
    policyId?: string;
    policyMode: 'template' | 'custom';
    customRules: CustomPolicyRule[];
    manualReview: boolean;
    description?: string;
    currentStep: number;
  };

  const { loadDraft, saveDraft, clearDraft } = useFormDraft<PublishDraft>(
    `dataspace-publish-${preselectedDataProductId ?? 'new'}`
  );
  const [pendingDraft, setPendingDraft] = useState<PublishDraft | null>(null);

  useEffect(() => {
    if (!isOpen || editing) {
      setPendingDraft(null);
      return;
    }
    setPendingDraft(loadDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editing]);

  const continueDraft = () => {
    if (!pendingDraft) return;
    setDataProductId(pendingDraft.dataProductId);
    setDataspaceId(pendingDraft.dataspaceId);
    setPolicyId(pendingDraft.policyId);
    setPolicyMode(pendingDraft.policyMode);
    setCustomRules(pendingDraft.customRules);
    setManualReview(pendingDraft.manualReview);
    setDescription(pendingDraft.description ?? '');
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

  const selectedProduct = useMemo(
    () => products.data?.find((d) => d.id === dataProductId),
    [products.data, dataProductId]
  );
  const selectedPolicy = useMemo(
    () => POLICY_PRESETS.find((p) => p.id === policyId),
    [policyId]
  );
  const selectedDataspace = useMemo(
    () => dataspaces.data?.find((d) => d.id === dataspaceId),
    [dataspaces.data, dataspaceId]
  );
  // An edited publication's product might no longer be listed as publishable
  // (its team or access type changed); its own name still shows.
  const productName = selectedProduct?.name ?? publication?.dataProductName;
  const dataspaceName = selectedDataspace?.label ?? dataspaceId;

  const publishSteps = useMemo(() => getPublishSteps(t), [t]);

  // Rules are already structured, so editing a template copies them into the
  // draft as the person's own: fresh ids, their authorship.
  const editSelectedAsCustom = () => {
    if (!selectedPolicy) return;
    const rules: CustomPolicyRule[] = selectedPolicy.clauses.map((c) => ({
      ...c,
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `edit-${Date.now()}-${c.id}`,
      authoredBy: currentUserId,
    }));
    setCustomRules(rules);
    setPolicyMode('custom');
    setEditingTemplateId(selectedPolicy.id);
  };

  const rules =
    policyMode === 'template' ? (selectedPolicy?.clauses ?? []) : customRules;
  // The publication this wizard edits or already created.
  const ownId = publication?.id ?? createdId;
  const blockedBy =
    dataspaceId && openPublicationIn(selectedProduct, dataspaceId, ownId);

  const isStepValid = (step: number): boolean =>
    (step === 0 && !!dataProductId) ||
    (step === 1 && !!dataspaceId && !blockedBy) ||
    (step === 2 && rules.length > 0) ||
    (step === 3 && [0, 1, 2].every(isStepValid));

  const goToStep = (step: number) => {
    setCurrentStep(step);
    setVisitedSteps((prev) => new Set(prev).add(step));
    setError(null);
  };

  const onPrevious = () => goToStep(Math.max(0, currentStep - 1));
  const onNext = () =>
    goToStep(Math.min(publishSteps.length - 1, currentStep + 1));

  const hasDraftContent = () =>
    !!(
      (!preselectedDataProductId && dataProductId) ||
      dataspaceId ||
      policyId ||
      customRules.length ||
      manualReview ||
      description ||
      currentStep > 0
    );

  const persistDraft = () => {
    if (editing) return;
    if (hasDraftContent()) {
      saveDraft({
        dataProductId,
        dataspaceId,
        policyId,
        policyMode,
        customRules,
        manualReview,
        description,
        currentStep,
      });
    } else {
      clearDraft();
    }
  };

  // Autosaves a new publication's progress while the wizard is open, so it
  // survives a refresh. Skipped while a previous draft awaits continue or
  // discard, so the blank form underneath doesn't overwrite it.
  useEffect(() => {
    if (!isOpen || pendingDraft || editing || outcome) return;
    const id = setTimeout(persistDraft, 600);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isOpen,
    pendingDraft,
    dataProductId,
    dataspaceId,
    policyId,
    policyMode,
    customRules,
    manualReview,
    description,
    currentStep,
  ]);

  const reset = () => {
    const start = initial();
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setDataProductId(start.dataProductId);
    setDataspaceId(start.dataspaceId);
    setPolicyId(start.policyId);
    setPolicyMode(start.policyMode);
    setCustomRules(start.customRules);
    setEditingTemplateId(undefined);
    setManualReview(start.manualReview);
    setDescription(start.description);
    setSearch('');
    setOutcome(null);
    setError(null);
    setCreated(undefined);
  };

  const handleClose = () => {
    if (busy) return;
    // Not after a recorded outcome: that already cleared the draft.
    if (!pendingDraft && !outcome) persistDraft();
    reset();
    onClose();
  };

  const body = (): ApiPublicationInput => ({
    dataspace_id: dataspaceId,
    description: description.trim(),
    policy_template_ref:
      policyMode === 'template'
        ? (policyId ?? '')
        : (publication?.policyTemplateRef ?? ''),
    manual_review_required: manualReview,
    rules: rulesToApi(rules),
  });

  // The draft is this wizard's own and was never submitted, so the person
  // loses nothing. Already gone is just as good.
  const discardDraftOfAnotherProduct = async (id: number) => {
    try {
      await deletePublication(id).unwrap();
    } catch (failure) {
      if (classifyPublicationError(failure).kind !== 'gone') throw failure;
    }
  };

  // Saves the publication (creating it the first time), then submits it when
  // asked. Never optimistic: the screen moves on only once the server agreed.
  const save = async (andSubmit: boolean) => {
    if (!dataProductId || !dataspaceId) return;
    if (andSubmit && !isStepValid(3)) return;
    setBusy(true);
    setError(null);
    let savedId = publication?.id;
    try {
      if (savedId === undefined && created) {
        if (created.dataProductId === dataProductId) {
          savedId = created.id;
        } else {
          await discardDraftOfAnotherProduct(created.id);
          setCreated(undefined);
        }
      }
      if (savedId === undefined) {
        const draft = await createPublication({
          ...body(),
          data_product: dataProductId,
          visibility: 'listed',
        }).unwrap();
        savedId = draft.id;
        setCreated({ id: draft.id, dataProductId });
      } else {
        await updatePublication({ id: savedId, changes: body() }).unwrap();
      }
    } catch (failure) {
      setError(
        t(publicationErrorMessageKey(classifyPublicationError(failure)))
      );
      setBusy(false);
      return;
    }
    if (andSubmit) {
      try {
        await submitPublication(savedId).unwrap();
      } catch (failure) {
        // The draft is saved; only the submit was refused. Say both.
        setError(
          t('dataspace.myShares.savedButNotSubmitted', {
            reason: t(
              publicationErrorMessageKey(classifyPublicationError(failure))
            ),
          })
        );
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    clearDraft();
    if (editing) {
      reset();
      onSaved?.();
      onClose();
      return;
    }
    setOutcome(andSubmit ? 'submitted' : 'drafted');
  };

  const filteredProducts = (products.data ?? []).filter(
    (d) => !search || d.name.toLowerCase().includes(search.toLowerCase())
  );

  if (!isOpen) return null;

  if (outcome) {
    return (
      <EntityModal
        isOpen
        onClose={handleClose}
        title={t('dataspace.publishModal.shareModalTitle')}
        steps={[]}
        currentStep={0}
        visitedSteps={new Set()}
        isStepValid={() => true}
        onStepClick={() => {}}
        onPrevious={() => {}}
        onNext={() => {}}
        onSubmit={() => {}}
        hideFooter
      >
        <div className="flex flex-col items-center justify-center text-center px-6 py-16">
          <div className="w-20 h-20 rounded-full bg-emerald-50 flex items-center justify-center mb-6">
            <CheckCircle2 className="w-10 h-10 text-emerald-600" />
          </div>
          <h3 className="text-2xl font-semibold text-[#111827] mb-3">
            {outcome === 'submitted'
              ? t('dataspace.publishModal.submittedForApprovalTitle')
              : t('dataspace.myShares.draftSavedTitle')}
          </h3>
          <p className="text-[15px] text-[#6b7280] max-w-md leading-7">
            {outcome === 'submitted' ? (
              <>
                {t('dataspace.publishModal.submittedForApprovalPrefix')}{' '}
                <span className="font-medium text-[#374151]">
                  {productName}
                </span>{' '}
                {t('dataspace.publishModal.submittedForApprovalTo')}{' '}
                <span className="font-medium text-[#374151]">
                  {dataspaceName}
                </span>{' '}
                {t('dataspace.publishModal.submittedForApprovalSuffix')}
              </>
            ) : (
              t('dataspace.myShares.draftSavedMessage', {
                product: productName,
                dataspace: dataspaceName,
              })
            )}
          </p>
          <div className="flex gap-3 mt-10">
            <Button
              variant="neutral"
              size="sm"
              onClick={() => {
                handleClose();
                router.push(
                  createdId !== undefined
                    ? `/dataspace/publications/${createdId}`
                    : '/dataspace/publications'
                );
              }}
            >
              {t('dataspace.myShares.openPublicationButton')}
            </Button>
            <Button variant="primary" size="sm" onClick={reset}>
              {t('dataspace.publishModal.publishAnotherButton')}
            </Button>
          </div>
        </div>
      </EntityModal>
    );
  }

  const loadFailed = products.isError || dataspaces.isError;

  return (
    <EntityModal
      isOpen
      onClose={handleClose}
      title={
        editing
          ? t('dataspace.myShares.editModalTitle')
          : t('dataspace.publishModal.shareModalTitle')
      }
      subtitle={
        editing
          ? t('dataspace.myShares.editModalSubtitle')
          : t('dataspace.publishModal.shareModalSubtitle')
      }
      steps={publishSteps}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={goToStep}
      onPrevious={onPrevious}
      onNext={onNext}
      onSubmit={() => save(!editing)}
      isSubmitDisabled={!isStepValid(3)}
      isSubmitting={busy}
      error={error}
      nextLabel={t('dataspace.publishModal.continueButton')}
      submitLabel={
        editing
          ? t('dataspace.myShares.saveChangesButton')
          : t('dataspace.publishModal.submitForApprovalButton')
      }
      secondaryAction={
        editing
          ? undefined
          : {
              label: t('dataspace.myShares.saveDraftButton'),
              onClick: () => save(false),
              testId: 'publish-wizard-save-draft',
            }
      }
      data-testid="publish-wizard-modal"
    >
      {pendingDraft && (
        <DraftBanner
          onContinue={continueDraft}
          onDiscard={discardDraft}
          testId="publish-wizard-draft-banner"
        />
      )}

      {loadFailed && (
        <EmptyState
          variant="flat"
          icon={Package}
          title={t('dataspace.myShares.wizardLoadFailed')}
        >
          <Button
            variant="neutral"
            size="sm"
            onClick={() => {
              products.refetch();
              dataspaces.refetch();
            }}
          >
            {t('dataspace.publicationsList.retry')}
          </Button>
        </EmptyState>
      )}

      {/* ── STEP 1 — Product ── */}
      {!loadFailed && currentStep === 0 && (
        <div>
          {editing ? (
            <div className="rounded-[12px] border border-[#e5e7eb] p-5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                <Package className="w-5 h-5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-[#111827]">
                  {productName}
                </p>
                <p className="text-sm text-[#6b7280] mt-1">
                  {t('dataspace.myShares.productFixedHint')}
                </p>
              </div>
            </div>
          ) : (
            <>
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder={t(
                  'dataspace.publishModal.searchDataProductsPlaceholder'
                )}
                className="mb-5"
              />
              {!products.isLoading && (products.data ?? []).length === 0 && (
                <EmptyState
                  variant="flat"
                  icon={Package}
                  title={t('dataspace.publishModal.noDataProductsTitle')}
                  description={t(
                    'dataspace.publishModal.noDataProductsDescription'
                  )}
                >
                  <Link
                    href={CREATE_PRODUCT_TO_SHARE_HREF}
                    className="text-sm font-medium text-primary-700 hover:text-primary-800"
                  >
                    {t('dataspace.myShares.goToDataProducts')}
                  </Link>
                </EmptyState>
              )}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredProducts.map((d) => {
                  const sel = d.id === dataProductId;
                  return (
                    <CardButton
                      key={d.id}
                      onClick={() => setDataProductId(d.id)}
                      selected={sel}
                      className="p-5"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                          <Package className="w-5 h-5 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-medium text-[#111827] leading-5">
                            {d.name}
                          </p>
                          {d.domain && (
                            <p className="text-sm text-[#6b7280] mt-1">
                              {d.domain}
                            </p>
                          )}
                        </div>
                        {sel && (
                          <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                        )}
                      </div>
                    </CardButton>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── STEP 2 — Dataspace ── */}
      {!loadFailed && currentStep === 1 && (
        <div>
          {!dataspaces.isLoading && (dataspaces.data ?? []).length === 0 && (
            <EmptyState
              variant="flat"
              icon={Globe}
              title={t('dataspace.myShares.noDataspacesTitle')}
              description={t('dataspace.myShares.noDataspacesDescription')}
            />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(dataspaces.data ?? []).map((d) => {
              const sel = d.id === dataspaceId;
              const holder = openPublicationIn(selectedProduct, d.id, ownId);
              const holderStatus =
                holder &&
                PUBLICATION_STATUS_BADGE[
                  publicationStatusFromApi(holder.status)
                ];
              return (
                <CardButton
                  key={d.id}
                  onClick={() => setDataspaceId(d.id)}
                  selected={sel}
                  disabled={!!holder}
                  className={`w-full p-6 ${holder ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[16px] font-medium text-[#111827]">
                        {d.label}
                      </p>
                      <p className="text-xs text-[#9ca3af] font-mono mt-1 truncate">
                        {d.id}
                      </p>
                      {holder && (
                        <p className="text-sm text-amber-700 mt-2">
                          {t('dataspace.myShares.alreadySharedHere', {
                            status: holderStatus
                              ? t(holderStatus.labelKey)
                              : holder.status,
                          })}
                        </p>
                      )}
                    </div>
                    {sel && (
                      <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                    )}
                  </div>
                </CardButton>
              );
            })}
          </div>
        </div>
      )}

      {/* ── STEP 3 — Rules ── */}
      {!loadFailed && currentStep === 2 && (
        <div>
          <div className="grid grid-cols-2 gap-3 mb-5">
            {(
              [
                {
                  id: 'template' as const,
                  Icon: FileText,
                  label: t('dataspace.publishModal.policyModeTemplateLabel'),
                  sub: t(
                    'dataspace.publishModal.policyModeTemplateDescription'
                  ),
                },
                {
                  id: 'custom' as const,
                  Icon: Settings2,
                  label: t('dataspace.publishModal.policyModeCustomLabel'),
                  sub: t('dataspace.publishModal.policyModeCustomDescription'),
                },
              ] as const
            ).map(({ id, Icon, label, sub }) => (
              <CardButton
                key={id}
                onClick={() => {
                  setPolicyMode(id);
                  setEditingTemplateId(undefined);
                }}
                selected={policyMode === id}
                className="flex items-start gap-3 p-4"
              >
                <div
                  className={`mt-0.5 flex-shrink-0 w-8 h-8 rounded-[8px] flex items-center justify-center ${
                    policyMode === id
                      ? 'bg-primary/15 text-primary'
                      : 'bg-[#F3F4F6] text-[#717171]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <p
                    className={`text-[13px] font-semibold leading-5 ${
                      policyMode === id ? 'text-primary' : 'text-[#0B0B0B]'
                    }`}
                  >
                    {label}
                  </p>
                  <p className="text-[11px] text-[#717171] leading-4 mt-0.5 line-clamp-1">
                    {sub}
                  </p>
                </div>
              </CardButton>
            ))}
          </div>

          {policyMode === 'template' ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-3">
                {POLICY_PRESETS.map((p) => {
                  const sel = p.id === policyId;
                  return (
                    <CardButton
                      key={p.id}
                      onClick={() => setPolicyId(p.id)}
                      selected={sel}
                      className="w-full text-left p-5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-semibold text-[#111827]">
                            {p.name}
                          </p>
                          <p className="text-sm text-[#6b7280] mt-1.5 leading-5">
                            {p.summary}
                          </p>
                        </div>
                        {sel && (
                          <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                        )}
                      </div>
                    </CardButton>
                  );
                })}
              </div>

              <div>
                {selectedPolicy ? (
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider">
                        {t('dataspace.publishModal.policyObligationsLabel')}
                      </p>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={editSelectedAsCustom}
                      >
                        {t('dataspace.publishModal.editSelectedPolicyButton')}
                      </Button>
                    </div>
                    <PolicyPreview policy={selectedPolicy} />
                  </div>
                ) : (
                  <div className="h-full min-h-[160px] rounded-[10px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                    <Shield className="w-8 h-8 text-[#d1d5db] mb-3" />
                    <p className="text-sm text-[#9ca3af]">
                      {t('dataspace.publishModal.selectPolicyPlaceholder')}
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <PolicyRuleBuilder
              key={editingTemplateId ?? 'blank'}
              rules={customRules}
              onChange={setCustomRules}
              mode="author"
              currentUserId={currentUserId}
            />
          )}
        </div>
      )}

      {/* ── STEP 4 — Reach & review ── */}
      {!loadFailed && currentStep === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-5">
            <div className="rounded-[10px] border border-[#e5e7eb] p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    {t('dataspace.publishModal.reviewEachRequestLabel')}
                  </p>
                  <p className="text-xs text-[#6b7280] mt-1.5 leading-5">
                    {t('dataspace.publishModal.reviewEachRequestDesc')}
                  </p>
                </div>
                <Switch
                  checked={manualReview}
                  onChange={setManualReview}
                  aria-label={
                    manualReview
                      ? t('dataspace.publishModal.turnOffManualReviewAria')
                      : t('dataspace.publishModal.turnOnManualReviewAria')
                  }
                />
              </div>
            </div>
            <Textarea
              label={t('dataspace.myShares.descriptionFieldLabel')}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={DESCRIPTION_MAX_LENGTH}
              placeholder={t('dataspace.myShares.descriptionFieldPlaceholder')}
            />
          </div>

          {/* Preview card */}
          <div>
            <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
              {t('dataspace.publishModal.whatOthersWillSeeLabel')}
            </p>
            {productName && dataspaceId ? (
              <div className="bg-gray-50 rounded-[12px] border border-dashed border-[#e5e7eb] p-5">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                    <Database className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#9ca3af]">
                      {t('dataspace.publishModal.yourOrganizationLabel')}
                    </p>
                    <p className="text-[15px] font-semibold text-[#111827] mt-0.5">
                      {productName}
                    </p>
                    {description.trim() && (
                      <p className="text-xs text-[#6b7280] mt-1 line-clamp-3">
                        {description.trim()}
                      </p>
                    )}
                  </div>
                </div>
                <div className="space-y-2.5 pt-4 border-t border-[#e5e7eb]">
                  <div className="flex items-center gap-2.5 text-sm text-[#6b7280]">
                    <Globe className="w-4 h-4 flex-shrink-0" />
                    <span>{dataspaceName}</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-sm text-[#6b7280]">
                    <Shield className="w-4 h-4 flex-shrink-0" />
                    <span>
                      {policyMode === 'custom'
                        ? t('dataspace.publishModal.customPolicySummary', {
                            count: customRules.length,
                          })
                        : (selectedPolicy?.name ?? (
                            <span className="italic text-[#9ca3af]">
                              {t('dataspace.publishModal.noPolicySelected')}
                            </span>
                          ))}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-[#9ca3af] mt-4 pt-3 border-t border-[#e5e7eb]">
                  {t('dataspace.publishModal.nothingGoesLiveNotice')}
                </p>
              </div>
            ) : (
              <div className="h-full min-h-[200px] rounded-[12px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Database className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  {t('dataspace.publishModal.completeEarlierStepsPlaceholder')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </EntityModal>
  );
}
