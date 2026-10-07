import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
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
  ToggleLeft,
  ToggleRight,
  Trash2,
  FileText,
  Settings2,
} from 'lucide-react';
import Button from '@/common/components/ui/Button';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { EmptyState } from '@/common/components/ui/EmptyState';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import {
  useTenantDataProducts,
  usePolicies,
  useDataspaces,
  useCurrentUserId,
} from '../hooks';
import type { CustomPolicyRule, PolicyTemplate } from '../interface';
import { POLICY_CLAUSE_STYLE, describeRule } from '../policy-utils';
import PolicyRuleBuilder from './PolicyRuleBuilder';

// The single implementation of the "Share a data product" wizard, used by both
// the Overview page and My Shares (publications list) — previously duplicated
// independently in each (and in OverviewView/PublicationDetailView before
// this consolidation), which is how the two copies drifted out of sync.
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

export default function PublishModal({
  isOpen,
  onClose,
  preselectedDataProductId,
}: {
  isOpen: boolean;
  onClose: () => void;
  preselectedDataProductId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const currentUserId = useCurrentUserId();

  const { data: dataProducts } = useTenantDataProducts();
  const { data: policies } = usePolicies();
  const { data: dataspaces } = useDataspaces();

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [dataProductId, setDataProductId] = useState<string | undefined>(
    preselectedDataProductId
  );
  const [dataspaceId, setDataspaceId] = useState<string | undefined>();
  const [policyId, setPolicyId] = useState<string | undefined>();
  const [policyMode, setPolicyMode] = useState<'template' | 'custom'>(
    'template'
  );
  const [customRules, setCustomRules] = useState<CustomPolicyRule[]>([]);
  // Set to a template awaiting delete confirmation. Only ever a template the
  // user saved themselves (see the isCustomTemplate check where this is set) —
  // built-in ones aren't deletable from here.
  const [deleteTemplateTarget, setDeleteTemplateTarget] =
    useState<PolicyTemplate | null>(null);
  const [customTemplates, setCustomTemplates] = useState<PolicyTemplate[]>([]);
  // Seed values only — PolicyRuleBuilder owns the live name/summary draft
  // once mounted (keyed by editingTemplateId, see its usage below), so these
  // are just what editSelectedAsCustom pre-fills a fresh instance with.
  const [seedTemplateName, setSeedTemplateName] = useState('');
  const [seedTemplateSummary, setSeedTemplateSummary] = useState('');
  // Set by editSelectedAsCustom to the template being edited, so proposing
  // under its own name isn't flagged as a collision with itself, and so
  // PolicyRuleBuilder remounts fresh (via its key) with that template's name
  // and summary seeded in. Cleared whenever the draft no longer represents
  // an edit of that specific template.
  const [editingTemplateId, setEditingTemplateId] = useState<
    string | undefined
  >(undefined);
  const [manualReview, setManualReview] = useState(false);
  const [search, setSearch] = useState('');
  const [submitted, setSubmitted] = useState(false);

  // Only the substantive wizard progress is persisted — PolicyRuleBuilder's
  // own in-progress rule form and template-propose fields aren't, same as
  // CreatePipelineModal only drafts its actual form data rather than every
  // piece of local state. Scoped by
  // preselectedDataProductId so a republish draft for one publication never
  // surfaces as "continue" over a different one (or over the generic
  // "Share a product" flow, which has none).
  type PublishDraft = {
    dataProductId?: string;
    dataspaceId?: string;
    policyId?: string;
    policyMode: 'template' | 'custom';
    customRules: CustomPolicyRule[];
    manualReview: boolean;
    currentStep: number;
  };

  const { loadDraft, saveDraft, clearDraft } = useFormDraft<PublishDraft>(
    `dataspace-publish-${preselectedDataProductId ?? 'new'}`
  );
  const [pendingDraft, setPendingDraft] = useState<PublishDraft | null>(null);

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
    setDataProductId(pendingDraft.dataProductId);
    setDataspaceId(pendingDraft.dataspaceId);
    setPolicyId(pendingDraft.policyId);
    setPolicyMode(pendingDraft.policyMode);
    setCustomRules(pendingDraft.customRules);
    setManualReview(pendingDraft.manualReview);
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

  // A proposed template is visible only to the person who proposed it until
  // a dataspace manager commits it (ADR §5) — everyone else, and the
  // organization's own template list, sees committed ones only. In this mock
  // world customTemplates only ever holds the current user's own proposals,
  // but the filter is written against currentUserId rather than assumed, so
  // it stays correct once proposals come from a real backend.
  const allPolicies = useMemo(
    () => [
      ...(policies ?? []),
      ...customTemplates.filter((p) => p.proposedBy === currentUserId),
    ],
    [policies, customTemplates, currentUserId]
  );

  const selectedDp = useMemo(
    () => dataProducts?.find((d) => d.id === dataProductId),
    [dataProducts, dataProductId]
  );
  const selectedPolicy = useMemo(
    () => allPolicies.find((p) => p.id === policyId),
    [allPolicies, policyId]
  );
  const selectedDataspace = useMemo(
    () => dataspaces?.find((d) => d.id === dataspaceId),
    [dataspaces, dataspaceId]
  );

  const publishSteps = useMemo(() => getPublishSteps(t), [t]);

  // Always proposes a new template — never reuses or replaces an existing
  // one, built-in or previously proposed (the policy contract
  // forbids mutating a policy URN in place). The publication being drafted
  // keeps its own customRules as what actually gets submitted; proposing a
  // template only adds a library entry for future reuse, it doesn't swap
  // this publication onto it. Called by PolicyRuleBuilder, which owns the
  // name/summary draft fields and its own success/error message display.
  const proposeTemplate = (
    name: string,
    summary: string,
    rules: CustomPolicyRule[]
  ): { ok: true } | { ok: false; error: string } => {
    const isDuplicate = allPolicies.some(
      (p) =>
        p.id !== editingTemplateId &&
        p.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (isDuplicate) {
      return {
        ok: false,
        error: t('dataspace.publishModal.duplicateTemplateNameError'),
      };
    }
    const newTemplate: PolicyTemplate = {
      id: `custom-${Date.now()}`,
      name,
      summary,
      clauses: rules,
      status: 'proposed',
      proposedBy: currentUserId,
    };
    setCustomTemplates((prev) => [...prev, newTemplate]);
    setEditingTemplateId(undefined);
    return { ok: true };
  };

  // Rules are already structured (type, action, constraint), so editing a
  // template just copies them into the draft rather than reverse-engineering
  // prose back into structure — nothing is lost or re-interpreted the way a
  // free-text round-trip used to. Fresh ids and authorship: from this point
  // the person editing is drafting their own copy, not the template's rules.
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
    setSeedTemplateName(selectedPolicy.name);
    setSeedTemplateSummary(selectedPolicy.summary);
    setEditingTemplateId(selectedPolicy.id);
  };

  const deleteCustomTemplate = (id: string) => {
    setCustomTemplates((prev) => prev.filter((t) => t.id !== id));
    if (policyId === id) setPolicyId(undefined);
    if (editingTemplateId === id) setEditingTemplateId(undefined);
  };

  const isStepValid = (step: number) =>
    (step === 0 && !!dataProductId) ||
    (step === 1 && !!dataspaceId) ||
    (step === 2 &&
      (policyMode === 'template' ? !!policyId : customRules.length > 0)) ||
    step === 3;

  const goToStep = (step: number) => {
    setCurrentStep(step);
    setVisitedSteps((prev) => new Set(prev).add(step));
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
      currentStep > 0
    );

  const persistDraft = () => {
    if (hasDraftContent()) {
      saveDraft({
        dataProductId,
        dataspaceId,
        policyId,
        policyMode,
        customRules,
        manualReview,
        currentStep,
      });
    } else {
      clearDraft();
    }
  };

  // Autosaves while the wizard is open so in-progress input survives a
  // refresh/crash, not just an explicit close. Skipped while a previous
  // draft is still awaiting continue/discard, so it isn't clobbered by the
  // still-blank form underneath the banner.
  useEffect(() => {
    if (!isOpen || pendingDraft) return;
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
    currentStep,
  ]);

  const handleClose = () => {
    // Not after a successful submit — that already cleared the draft, and
    // the still-populated fields on the success screen would otherwise
    // resurrect it as if it were still in progress.
    if (!pendingDraft && !submitted) persistDraft();
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setDataProductId(preselectedDataProductId);
    setDataspaceId(undefined);
    setPolicyId(undefined);
    setPolicyMode('template');
    setCustomRules([]);
    setSeedTemplateName('');
    setSeedTemplateSummary('');
    setEditingTemplateId(undefined);
    setManualReview(false);
    setSearch('');
    setSubmitted(false);
    onClose();
  };

  // No success toast here — the success screen right after (submitted &&
  // ... below) already says the publication was submitted, and #1221 dropped
  // the equivalent toast from the old wizard on main for the same reason.
  const submit = () => {
    setSubmitted(true);
    clearDraft();
  };

  const filteredDps = (dataProducts ?? []).filter(
    (d) => !search || d.name.toLowerCase().includes(search.toLowerCase())
  );

  if (!isOpen) return null;

  if (submitted) {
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
            {t('dataspace.publishModal.submittedForApprovalTitle')}
          </h3>
          <p className="text-[15px] text-[#6b7280] max-w-md leading-7">
            {t('dataspace.publishModal.submittedForApprovalPrefix')}{' '}
            <span className="font-medium text-[#374151]">
              {selectedDp?.name}
            </span>{' '}
            {t('dataspace.publishModal.submittedForApprovalTo')}{' '}
            <span className="font-medium text-[#374151]">
              {selectedDataspace?.name}
            </span>{' '}
            {t('dataspace.publishModal.submittedForApprovalSuffix')}
          </p>
          <div className="flex gap-3 mt-10">
            <Button
              variant="neutral"
              size="sm"
              onClick={() => {
                handleClose();
                router.push('/dataspace/publications');
              }}
            >
              {t('dataspace.publishModal.viewMySharesButton')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSubmitted(false);
                setCurrentStep(0);
                setVisitedSteps(new Set([0]));
                setDataProductId(preselectedDataProductId);
                setDataspaceId(undefined);
                setPolicyId(undefined);
                setPolicyMode('template');
                setCustomRules([]);
                setSeedTemplateName('');
                setSeedTemplateSummary('');
                setEditingTemplateId(undefined);
                setManualReview(false);
                setSearch('');
              }}
            >
              {t('dataspace.publishModal.publishAnotherButton')}
            </Button>
          </div>
        </div>
      </EntityModal>
    );
  }

  return (
    <EntityModal
      isOpen
      onClose={handleClose}
      title={t('dataspace.publishModal.shareModalTitle')}
      subtitle={t('dataspace.publishModal.shareModalSubtitle')}
      steps={publishSteps}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={goToStep}
      onPrevious={onPrevious}
      onNext={onNext}
      onSubmit={submit}
      nextLabel={t('dataspace.publishModal.continueButton')}
      submitLabel={t('dataspace.publishModal.submitForApprovalButton')}
      data-testid="publish-wizard-modal"
    >
      {pendingDraft && (
        <DraftBanner
          onContinue={continueDraft}
          onDiscard={discardDraft}
          testId="publish-wizard-draft-banner"
        />
      )}

      {/* ── STEP 1 — Product ── */}
      {currentStep === 0 && (
        <div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t(
              'dataspace.publishModal.searchDataProductsPlaceholder'
            )}
            className="mb-5"
          />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDps.map((d) => {
              const sel = d.id === dataProductId;
              return (
                <button
                  key={d.id}
                  onClick={() => setDataProductId(d.id)}
                  className={`text-left p-5 rounded-[12px] border-2 transition-colors ${
                    sel
                      ? 'border-primary bg-primary-50/50'
                      : 'border-[#e5e7eb] hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                      <Package className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-medium text-[#111827] leading-5">
                        {d.name}
                      </p>
                      <p className="text-sm text-[#6b7280] mt-1">{d.domain}</p>
                    </div>
                    {sel && (
                      <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── STEP 2 — Dataspace ── */}
      {currentStep === 1 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(dataspaces ?? []).map((d) => {
            const sel = d.id === dataspaceId;
            return (
              <button
                key={d.id}
                onClick={() => setDataspaceId(d.id)}
                className={`w-full text-left p-6 rounded-[12px] border-2 transition-colors ${
                  sel
                    ? 'border-primary bg-primary-50/50'
                    : 'border-[#e5e7eb] hover:border-gray-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[16px] font-medium text-[#111827]">
                      {d.name}
                    </p>
                    <p className="text-sm text-[#6b7280] mt-1.5 leading-6">
                      {d.description}
                    </p>
                    <p className="text-sm text-[#9ca3af] mt-2">
                      {t('dataspace.publishModal.memberOrgsCount', {
                        count: d.memberCount,
                      })}
                    </p>
                  </div>
                  {sel && (
                    <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ── STEP 3 — Policy ── */}
      {currentStep === 2 && (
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
              <button
                key={id}
                type="button"
                onClick={() => {
                  setPolicyMode(id);
                  setEditingTemplateId(undefined);
                }}
                className={`flex items-start gap-3 p-4 rounded-[10px] border-2 text-left transition-all duration-150 ${
                  policyMode === id
                    ? 'border-primary bg-primary/5'
                    : 'border-[#EBE6E8] bg-white hover:border-primary/40 hover:bg-[#FAFAFA]'
                }`}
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
              </button>
            ))}
          </div>

          {policyMode === 'template' ? (
            allPolicies.length === 0 ? (
              <EmptyState
                variant="flat"
                icon={Shield}
                title={t('dataspace.publishModal.noTemplatesTitle')}
                description={t('dataspace.publishModal.noTemplatesDescription')}
              >
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setPolicyMode('custom')}
                >
                  {t('dataspace.publishModal.policyModeCustomLabel')}
                </Button>
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-3">
                  {allPolicies.map((p) => {
                    const sel = p.id === policyId;
                    const isProposed = p.status === 'proposed';
                    return (
                      <div
                        key={p.id}
                        role={isProposed ? undefined : 'button'}
                        tabIndex={isProposed ? undefined : 0}
                        onClick={
                          isProposed ? undefined : () => setPolicyId(p.id)
                        }
                        onKeyDown={
                          isProposed
                            ? undefined
                            : (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setPolicyId(p.id);
                                }
                              }
                        }
                        className={`w-full text-left p-5 rounded-[12px] border-2 transition-colors ${
                          isProposed
                            ? 'border-[#e5e7eb] cursor-default'
                            : sel
                              ? 'border-primary bg-primary-50/50 cursor-pointer'
                              : 'border-[#e5e7eb] hover:border-gray-300 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] font-semibold text-[#111827]">
                              {p.name}
                            </p>
                            <p className="text-sm text-[#6b7280] mt-1.5 leading-5">
                              {p.summary}
                            </p>
                            {isProposed && (
                              <p className="inline-flex items-center mt-2 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                                {t(
                                  'dataspace.publishModal.proposedTemplateBadge'
                                )}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0 mt-0.5">
                            {sel && <Check className="w-4 h-4 text-primary" />}
                            {isProposed && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTemplateTarget(p);
                                }}
                                aria-label={t('buttons.delete')}
                                className="text-[#9ca3af] hover:text-red-600 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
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
            )
          ) : (
            <PolicyRuleBuilder
              key={editingTemplateId ?? 'blank'}
              rules={customRules}
              onChange={setCustomRules}
              mode="author"
              currentUserId={currentUserId}
              initialTemplateName={seedTemplateName}
              initialTemplateSummary={seedTemplateSummary}
              onProposeTemplate={proposeTemplate}
            />
          )}

          {deleteTemplateTarget && (
            <ConfirmationModal
              variant="danger"
              title={t('dataspace.publishModal.deleteTemplateConfirmTitle')}
              message={t('dataspace.publishModal.deleteTemplateConfirmMessage')}
              detail={deleteTemplateTarget.name}
              confirmLabel={t('buttons.delete')}
              cancelLabel={t('buttons.cancel')}
              onConfirm={() => deleteCustomTemplate(deleteTemplateTarget.id)}
              onClose={() => setDeleteTemplateTarget(null)}
            />
          )}
        </div>
      )}

      {/* ── STEP 4 — Reach & review ── */}
      {currentStep === 3 && (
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
                <button
                  onClick={() => setManualReview((v) => !v)}
                  className="flex-shrink-0 mt-0.5 text-primary hover:text-primary-hover transition-colors"
                  aria-label={
                    manualReview
                      ? t('dataspace.publishModal.turnOffManualReviewAria')
                      : t('dataspace.publishModal.turnOnManualReviewAria')
                  }
                >
                  {manualReview ? (
                    <ToggleRight className="w-10 h-10" />
                  ) : (
                    <ToggleLeft className="w-10 h-10 text-[#9ca3af]" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Preview card */}
          <div>
            <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
              {t('dataspace.publishModal.whatOthersWillSeeLabel')}
            </p>
            {selectedDp && selectedDataspace ? (
              <div className="bg-gray-50 rounded-[12px] border border-dashed border-[#e5e7eb] p-5">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                    <Database className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-[#9ca3af]">
                      {t('dataspace.publishModal.yourOrganizationLabel')}
                    </p>
                    <p className="text-[15px] font-semibold text-[#111827] mt-0.5">
                      {selectedDp.name}
                    </p>
                    <p className="text-xs text-[#6b7280] mt-0.5">
                      {selectedDp.domain}
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5 pt-4 border-t border-[#e5e7eb]">
                  <div className="flex items-center gap-2.5 text-sm text-[#6b7280]">
                    <Globe className="w-4 h-4 flex-shrink-0" />
                    <span>{selectedDataspace.name}</span>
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
