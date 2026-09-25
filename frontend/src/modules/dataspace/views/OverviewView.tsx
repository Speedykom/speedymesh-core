import { useTranslation } from 'react-i18next';
import { useState, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import { reportGlobalInfo } from '@/common/utils/globalNotificationStore';
import {
  Package,
  Clock,
  Ban,
  Inbox,
  AlertCircle,
  Globe,
  Search,
  Send,
  Upload,
  ArrowRight,
  Users,
  Lock,
  Eye,
  EyeOff,
  Download,
  Shield,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  FileSignature,
  Check,
  Database,
  ToggleLeft,
  ToggleRight,
  ClipboardCheck,
  Plus,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { StatCard } from '@/common/components/ui/StatCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import Button from '@/common/components/ui/Button';
import Tabs from '@/common/components/ui/Tabs';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import type {
  AuditEvent,
  AuditEventType,
  PolicyClauseType,
  PolicyTemplate,
} from '../interface';
import {
  useMetrics,
  useAudit,
  usePublications,
  useMyRequests,
  useDataspaceRole,
  useIsDataspaceOrgAdmin,
  useDataspaceTabs,
  useTenantDataProducts,
  usePolicies,
  useDataspaces,
} from '../hooks';

// ─── Hardcoded here for now — not shared components ───────────────────────
// These only appear on this page (and, for the publish wizard, behind its own
// button here) so they stay local instead of living in the shared ui library.

function ModeTag({ mode }: { mode: 'share' | 'consume' }) {
  const { t } = useTranslation();
  const cfg =
    mode === 'share'
      ? {
          label: t('dataspace.overview.modeSharing'),
          cls: 'bg-primary/10 text-primary-700 border-primary/20',
        }
      : {
          label: t('dataspace.overview.modeConsuming'),
          cls: 'bg-blue-50 text-blue-700 border-blue-200',
        };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11px] font-medium border ${cfg.cls}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${mode === 'share' ? 'bg-primary' : 'bg-blue-500'}`}
      />
      {cfg.label}
    </span>
  );
}

const DATASPACE_EVENT_META: Record<
  AuditEventType,
  { color: string; icon: ReactNode }
> = {
  CATALOGUE_VIEWED: { color: '#2563eb', icon: <Eye size={20} /> },
  TRANSFER_REQUESTED: {
    color: 'rgb(var(--color-primary))',
    icon: <Download size={20} />,
  },
  POLICY_CHECK_PASSED: { color: '#059669', icon: <Shield size={20} /> },
  POLICY_CHECK_FAILED: { color: '#dc2626', icon: <ShieldAlert size={20} /> },
  PUBLICATION_APPROVED: {
    color: '#059669',
    icon: <CheckCircle2 size={20} />,
  },
  PUBLICATION_REJECTED: { color: '#dc2626', icon: <XCircle size={20} /> },
  PUBLICATION_DATASPACE_REFUSED: {
    color: '#ea580c',
    icon: <ShieldAlert size={20} />,
  },
  PUBLICATION_REVOKED: { color: '#dc2626', icon: <Ban size={20} /> },
  AGREEMENT_SIGNED: { color: '#9333ea', icon: <FileSignature size={20} /> },
};

function auditEventsToActivityFeedItems(events: AuditEvent[]) {
  return events.map((e) => ({
    id: e.id,
    event_type: e.type,
    resource_name: e.assetName ? `${e.detail} (${e.assetName})` : e.detail,
    user_name: e.actorOrg,
    timestamp: e.timestamp,
  }));
}

// Hardcoded here for now — not a shared component. Duplicated in PublicationsListView.tsx
// and PublicationDetailView.tsx, which also need their own "Share a product" entry point.
function getPublishSteps(t: (key: string) => string): EntityModalStep[] {
  return [
    {
      label: t('dataspace.overview.publishStepProductLabel'),
      icon: Package,
      title: t('dataspace.overview.publishStepProductTitle'),
      subtitle: t('dataspace.overview.publishStepProductSubtitle'),
    },
    {
      label: t('dataspace.overview.publishStepDataspaceLabel'),
      icon: Globe,
      title: t('dataspace.overview.publishStepDataspaceTitle'),
      subtitle: t('dataspace.overview.publishStepDataspaceSubtitle'),
    },
    {
      label: t('dataspace.overview.publishStepRulesLabel'),
      icon: Shield,
      title: t('dataspace.overview.publishStepRulesTitle'),
      subtitle: t('dataspace.overview.publishStepRulesSubtitle'),
    },
    {
      label: t('dataspace.overview.publishStepReachLabel'),
      icon: Users,
      title: t('dataspace.overview.publishStepReachTitle'),
      subtitle: t('dataspace.overview.publishStepReachSubtitle'),
    },
  ];
}

function getPolicyClauseStyle(
  t: (key: string) => string
): Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string; label: string }
> {
  return {
    permission: {
      icon: Check,
      cls: 'text-primary',
      label: t('dataspace.overview.policyClauseMay'),
    },
    prohibition: {
      icon: Ban,
      cls: 'text-red-600',
      label: t('dataspace.overview.policyClauseMustNot'),
    },
    duty: {
      icon: ClipboardCheck,
      cls: 'text-amber-600',
      label: t('dataspace.overview.policyClauseMust'),
    },
  };
}

function PolicyPreview({ policy }: { policy: PolicyTemplate }) {
  const { t } = useTranslation();
  const policyClauseStyle = getPolicyClauseStyle(t);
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
              const { icon: Icon, cls, label } = policyClauseStyle[c.type];
              return (
                <li
                  key={i}
                  className="flex items-start gap-2 text-xs text-[#374151]"
                >
                  <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`} />
                  <span>
                    <span className={`font-medium ${cls}`}>{label}</span>{' '}
                    {c.text}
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

function PublishModal({
  isOpen,
  onClose,
  preselectedProductId,
}: {
  isOpen: boolean;
  onClose: () => void;
  preselectedProductId?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const PUBLISH_STEPS = useMemo(() => getPublishSteps(t), [t]);

  const { data: dataProducts } = useTenantDataProducts();
  const { data: policies } = usePolicies();
  const { data: dataspaces } = useDataspaces();

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [dataProductId, setDataProductId] = useState<string | undefined>(
    preselectedProductId
  );
  const [dataspaceId, setDataspaceId] = useState<string | undefined>();
  const [policyId, setPolicyId] = useState<string | undefined>();
  const [visibility, setVisibility] = useState<'LISTED' | 'UNLISTED'>('LISTED');
  const [manualReview, setManualReview] = useState(false);
  const [search, setSearch] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const selectedDp = useMemo(
    () => dataProducts?.find((d) => d.id === dataProductId),
    [dataProducts, dataProductId]
  );
  const selectedPolicy = useMemo(
    () => policies?.find((p) => p.id === policyId),
    [policies, policyId]
  );
  const selectedDataspace = useMemo(
    () => dataspaces?.find((d) => d.id === dataspaceId),
    [dataspaces, dataspaceId]
  );

  const isStepValid = (step: number) =>
    (step === 0 && !!dataProductId) ||
    (step === 1 && !!dataspaceId) ||
    (step === 2 && !!policyId) ||
    step === 3;

  const goToStep = (step: number) => {
    setCurrentStep(step);
    setVisitedSteps((prev) => new Set(prev).add(step));
  };

  const onPrevious = () => goToStep(Math.max(0, currentStep - 1));
  const onNext = () =>
    goToStep(Math.min(PUBLISH_STEPS.length - 1, currentStep + 1));

  const handleClose = () => {
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setDataProductId(preselectedProductId);
    setDataspaceId(undefined);
    setPolicyId(undefined);
    setVisibility('LISTED');
    setManualReview(false);
    setSearch('');
    setSubmitted(false);
    onClose();
  };

  const submit = () => {
    setSubmitted(true);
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
        title={t('dataspace.overview.shareDataProductTitle')}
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
            {t('dataspace.overview.submittedForApprovalTitle')}
          </h3>
          <p className="text-[15px] text-[#6b7280] max-w-md leading-7">
            {t('dataspace.overview.publicationOfPrefix')}{' '}
            <span className="font-medium text-[#374151]">
              {selectedDp?.name}
            </span>{' '}
            {t('dataspace.overview.publicationOfMiddle')}{' '}
            <span className="font-medium text-[#374151]">
              {selectedDataspace?.name}
            </span>{' '}
            {t('dataspace.overview.publicationOfSuffix')}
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
              {t('dataspace.overview.viewMySharesButton')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSubmitted(false);
                setCurrentStep(0);
                setVisitedSteps(new Set([0]));
                setDataProductId(preselectedProductId);
                setDataspaceId(undefined);
                setPolicyId(undefined);
                setManualReview(false);
                setSearch('');
              }}
            >
              {t('dataspace.overview.publishAnotherButton')}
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
      title={t('dataspace.overview.shareDataProductTitle')}
      subtitle={t('dataspace.overview.shareDataProductSubtitle')}
      steps={PUBLISH_STEPS}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={goToStep}
      onPrevious={onPrevious}
      onNext={onNext}
      onSubmit={submit}
      nextLabel={t('dataspace.overview.continueButton')}
      submitLabel={t('dataspace.overview.submitForApprovalButton')}
      data-testid="publish-wizard-modal"
    >
      {/* ── STEP 1 — Product ── */}
      {currentStep === 0 && (
        <div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('dataspace.overview.searchDataProductsPlaceholder')}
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
                      {t('dataspace.overview.memberOrgsCount', {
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
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            {(policies ?? []).map((p) => {
              const sel = p.id === policyId;
              return (
                <button
                  key={p.id}
                  onClick={() => setPolicyId(p.id)}
                  className={`w-full text-left p-5 rounded-[12px] border-2 transition-colors ${
                    sel
                      ? 'border-primary bg-primary-50/50'
                      : 'border-[#e5e7eb] hover:border-gray-300'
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
                    </div>
                    {sel && (
                      <Check className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
            <div className="pt-2">
              <button
                onClick={() =>
                  reportGlobalInfo(
                    'dataspace-policy-request',
                    t('dataspace.overview.policyRequestToast')
                  )
                }
                className="text-xs text-primary-700 hover:text-primary-800 underline"
              >
                {t('dataspace.overview.requestNewPolicyButton')}
              </button>
            </div>
          </div>

          <div>
            {selectedPolicy ? (
              <div>
                <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
                  {t('dataspace.overview.policyObligationsLabel')}
                </p>
                <PolicyPreview policy={selectedPolicy} />
              </div>
            ) : (
              <div className="h-full min-h-[160px] rounded-[10px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Shield className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  {t('dataspace.overview.selectPolicyPlaceholder')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── STEP 4 — Reach & review ── */}
      {currentStep === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-5">
            <div>
              <p className="text-sm font-medium text-[#374151] mb-3">
                {t('dataspace.overview.visibilityInCatalogueLabel')}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    val: 'LISTED' as const,
                    Icon: Eye,
                    title: t('dataspace.overview.visibilityListedTitle'),
                    desc: t('dataspace.overview.visibilityListedDesc'),
                  },
                  {
                    val: 'UNLISTED' as const,
                    Icon: EyeOff,
                    title: t('dataspace.overview.visibilityUnlistedTitle'),
                    desc: t('dataspace.overview.visibilityUnlistedDesc'),
                  },
                ].map(({ val, Icon, title, desc }) => (
                  <button
                    key={val}
                    onClick={() => setVisibility(val)}
                    className={`p-4 rounded-[10px] border-2 text-left transition-colors ${
                      visibility === val
                        ? 'border-primary bg-primary-50/50'
                        : 'border-[#e5e7eb] hover:border-gray-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <Icon className="w-4 h-4 text-[#374151]" />
                      <p className="text-sm font-medium text-[#111827]">
                        {title}
                      </p>
                      {visibility === val && (
                        <Check className="w-4 h-4 text-primary ml-auto" />
                      )}
                    </div>
                    <p className="text-xs text-[#6b7280] leading-4">{desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-[10px] border border-[#e5e7eb] p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-[#111827]">
                    {t('dataspace.overview.reviewEachRequestLabel')}
                  </p>
                  <p className="text-xs text-[#6b7280] mt-1.5 leading-5">
                    {t('dataspace.overview.reviewEachRequestDescription')}
                  </p>
                </div>
                <button
                  onClick={() => setManualReview((v) => !v)}
                  className="flex-shrink-0 mt-0.5 text-primary hover:text-primary-hover transition-colors"
                  aria-label={
                    manualReview
                      ? t('dataspace.overview.turnOffManualReviewAriaLabel')
                      : t('dataspace.overview.turnOnManualReviewAriaLabel')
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
              {t('dataspace.overview.whatOthersWillSeeLabel')}
            </p>
            {selectedDp && selectedDataspace ? (
              <div className="bg-gray-50 rounded-[12px] border border-dashed border-[#e5e7eb] p-5">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                    <Database className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-[#9ca3af]">
                      {t('dataspace.overview.yourOrganizationLabel')}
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
                      {selectedPolicy?.name ?? (
                        <span className="italic text-[#9ca3af]">
                          {t('dataspace.overview.noPolicySelected')}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-sm text-[#6b7280]">
                    {visibility === 'LISTED' ? (
                      <>
                        <Eye className="w-4 h-4 flex-shrink-0" />
                        <span>
                          {t('dataspace.overview.listedDiscoverableText')}
                        </span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-4 h-4 flex-shrink-0" />
                        <span>
                          {t('dataspace.overview.unlistedDirectLinkText')}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-xs text-[#9ca3af] mt-4 pt-3 border-t border-[#e5e7eb]">
                  {t('dataspace.overview.pendingApproverFootnote')}
                </p>
              </div>
            ) : (
              <div className="h-full min-h-[200px] rounded-[12px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Database className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  {t('dataspace.overview.completeEarlierStepsPlaceholder')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </EntityModal>
  );
}

export default function OverviewView() {
  const { t } = useTranslation();
  const router = useRouter();
  const role = useDataspaceRole();
  const isManager = role === 'dataspace_manager';
  // The Approvals page itself is gated on the real realm role, not the mock
  // manager role above — link there only when both agree, or a standard user
  // (isManager true, isOrgAdmin false) lands on the 401 page.
  const isOrgAdmin = useIsDataspaceOrgAdmin();
  const canReviewApprovals = isManager && isOrgAdmin;
  const { data: metrics, isLoading: mLoading } = useMetrics();
  const { data: audit, isLoading: auditLoading } = useAudit();
  const { data: publications, isLoading: pLoading } = usePublications();
  const { data: myRequests } = useMyRequests();
  const dsTabs = useDataspaceTabs();
  const [publishOpen, setPublishOpen] = useState(false);

  const isLoading = mLoading || pLoading;
  const hasSharing = (publications?.length ?? 0) > 0;
  const hasConsuming = (myRequests?.length ?? 0) > 0;
  const isNew = !hasSharing && !hasConsuming;
  const pendingCount = metrics?.pendingApproval ?? 0;
  const declinedRequests = (myRequests ?? []).filter(
    (r) => r.status === 'DECLINED'
  ).length;
  const rejectedPublications = (publications ?? []).filter(
    (p) => p.status === 'REJECTED'
  ).length;

  const topShares = useMemo(
    () =>
      (publications ?? [])
        .filter((p) => p.status === 'APPROVED')
        .sort((a, b) => b.requestsCount - a.requestsCount)
        .slice(0, 3),
    [publications]
  );
  const openRequests = useMemo(
    () =>
      (myRequests ?? [])
        .filter(
          (r) =>
            r.status === 'PENDING_PROVIDER_REVIEW' ||
            r.status === 'AWAITING_DELIVERY' ||
            r.status === 'AGREEMENT_SIGNED'
        )
        .slice(0, 3),
    [myRequests]
  );

  // Two different situations, two different screens: a deployment that was never set up
  // for a dataspace has nothing to show at all, while a person without a role here still
  // belongs to an org that has one — that's a permissions message, not a call to action.
  if (role === 'none') {
    return null;
  }

  if (role === 'no_role') {
    return (
      <div className="flex flex-col gap-6">
        <PageHeading
          title={t('dataspace.overview.pageTitle')}
          className="mb-0"
        />
        <EmptyState
          variant="flat"
          icon={Lock}
          title={t('dataspace.overview.noRoleTitle')}
          description={t('dataspace.overview.noRoleDescription')}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.overview.pageTitle')}
        subtitle={t('dataspace.overview.pageSubtitle')}
        className="mb-0"
        action={
          !isLoading && !isNew ? (
            <div className="flex gap-2">
              <Button
                variant="neutral"
                size="md"
                icon={Search}
                onClick={() => router.push('/dataspace/catalogue')}
              >
                {t('dataspace.overview.browseCatalogueButton')}
              </Button>
              <Button
                variant="primary"
                size="md"
                icon={Plus}
                onClick={() => setPublishOpen(true)}
              >
                {t('dataspace.overview.shareAProductButton')}
              </Button>
            </div>
          ) : undefined
        }
      />

      {dsTabs && <Tabs {...dsTabs} className="mb-0" />}

      {isLoading ? (
        <PageLoader />
      ) : isNew ? (
        // First-time / empty landing — the guided hub
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
        >
          <div className="mb-8 max-w-2xl">
            <h2 className="text-lg font-medium text-[#111827]">
              {t('dataspace.overview.welcomeTitle')}
            </h2>
            <p className="text-sm text-[#6b7280] mt-1.5 leading-6">
              {t('dataspace.overview.welcomeDescription')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              onClick={() => router.push('/dataspace/publications/new')}
              className="text-left bg-white border border-[#e5e7eb] rounded-lg p-6 hover:border-primary/40 transition-colors group"
            >
              <div className="flex items-center gap-3 mb-4">
                <Upload className="w-4 h-4 text-primary" strokeWidth={1.75} />
                <ModeTag mode="share" />
              </div>
              <h3 className="text-base font-medium text-[#111827] mb-2">
                {t('dataspace.overview.shareYourDataProductsTitle')}
              </h3>
              <p className="text-sm text-[#6b7280] leading-6 mb-4">
                {t('dataspace.overview.shareYourDataProductsDescription')}
              </p>
              <span className="text-sm font-medium text-primary-700 inline-flex items-center gap-1">
                {t('dataspace.overview.publishAProductLink')}
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </button>

            <button
              onClick={() => router.push('/dataspace/catalogue')}
              className="text-left bg-white border border-[#e5e7eb] rounded-lg p-6 hover:border-primary/40 transition-colors group"
            >
              <div className="flex items-center gap-3 mb-4">
                <Search className="w-4 h-4 text-[#374151]" strokeWidth={1.75} />
                <ModeTag mode="consume" />
              </div>
              <h3 className="text-base font-medium text-[#111827] mb-2">
                {t('dataspace.overview.discoverDataTitle')}
              </h3>
              <p className="text-sm text-[#6b7280] leading-6 mb-4">
                {t('dataspace.overview.discoverDataDescription')}
              </p>
              <span className="text-sm font-medium text-[#374151] inline-flex items-center gap-1">
                {t('dataspace.overview.browseCatalogueButton')}
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </button>
          </div>
        </motion.div>
      ) : (
        // Populated overview — the working hub
        <>
          {/* Attention row — pending approvals, rejected publications, or declined requests */}
          {(pendingCount > 0 ||
            rejectedPublications > 0 ||
            declinedRequests > 0) && (
            <div className="space-y-2">
              {pendingCount > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-[12px] p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                      <AlertCircle className="w-4 h-4 text-amber-700" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-amber-900">
                        {isManager
                          ? t(
                              'dataspace.overview.pendingApprovalManagerMessage',
                              {
                                count: pendingCount,
                              }
                            )
                          : t('dataspace.overview.pendingApprovalSelfMessage', {
                              count: pendingCount,
                            })}
                      </p>
                      <p className="text-xs text-amber-800/80">
                        {isManager
                          ? t('dataspace.overview.pendingApprovalManagerHint')
                          : t('dataspace.overview.pendingApprovalSelfHint')}
                      </p>
                    </div>
                  </div>
                  {canReviewApprovals && (
                    <Link
                      href="/dataspace/approvals"
                      className="text-sm font-medium text-amber-900 hover:text-amber-950 whitespace-nowrap px-3 py-1.5 rounded-md hover:bg-amber-100"
                    >
                      {t('dataspace.overview.reviewLink')}
                    </Link>
                  )}
                </div>
              )}
              {rejectedPublications > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-[12px] p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                      <AlertCircle className="w-4 h-4 text-red-700" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-red-900">
                        {t('dataspace.overview.rejectedPublicationsMessage', {
                          count: rejectedPublications,
                        })}
                      </p>
                      <p className="text-xs text-red-800/80">
                        {t('dataspace.overview.rejectedPublicationsHint')}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/dataspace/publications?status=rejected"
                    className="text-sm font-medium text-red-900 hover:text-red-950 whitespace-nowrap px-3 py-1.5 rounded-md hover:bg-red-100"
                  >
                    {t('dataspace.overview.seeDetailsLink')}
                  </Link>
                </div>
              )}
              {declinedRequests > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-[12px] p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                      <AlertCircle className="w-4 h-4 text-red-700" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-red-900">
                        {t('dataspace.overview.declinedRequestsMessage', {
                          count: declinedRequests,
                        })}
                      </p>
                      <p className="text-xs text-red-800/80">
                        {t('dataspace.overview.declinedRequestsHint')}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/dataspace/my-requests?status=DECLINED"
                    className="text-sm font-medium text-red-900 hover:text-red-950 whitespace-nowrap px-3 py-1.5 rounded-md hover:bg-red-100"
                  >
                    {t('dataspace.overview.seeDetailsLink')}
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* SHARING half */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <ModeTag mode="share" />
              <h2 className="text-sm font-medium text-[#111827]">
                {t('dataspace.overview.sharingSectionTitle')}
              </h2>
            </div>
            <div
              className={`grid gap-3 ${isManager ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'}`}
            >
              <Link href="/dataspace/publications?status=live">
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.liveSharesLabel')}
                  value={metrics?.sharedAssets ?? 0}
                  icon={Package}
                  accent="bg-emerald-50 text-emerald-700"
                />
              </Link>
              <Link
                href={
                  canReviewApprovals
                    ? '/dataspace/approvals'
                    : '/dataspace/publications'
                }
              >
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.pendingApprovalLabel')}
                  value={metrics?.pendingApproval ?? 0}
                  icon={Clock}
                  accent="bg-amber-50 text-amber-600"
                />
              </Link>
              {isManager && (
                <Link href="/dataspace/requests-received">
                  <StatCard
                    variant="hero"
                    label={t('dataspace.overview.requestsIReceivedLabel')}
                    value={metrics?.activeRequests ?? 0}
                    icon={Inbox}
                    accent="bg-primary/10 text-primary"
                  />
                </Link>
              )}
              <Link href="/dataspace/publications?status=revoked">
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.revokedLabel')}
                  value={metrics?.revoked ?? 0}
                  icon={Ban}
                  accent="bg-red-50 text-red-600"
                />
              </Link>
            </div>
          </div>

          {/* CONSUMING half */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <ModeTag mode="consume" />
              <h2 className="text-sm font-medium text-[#111827]">
                {t('dataspace.overview.consumingSectionTitle')}
              </h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Link href="/dataspace/catalogue">
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.availableInCatalogueLabel')}
                  value={metrics?.availableInCatalogue ?? 0}
                  icon={Globe}
                  accent="bg-primary/10 text-primary"
                />
              </Link>
              <Link href="/dataspace/my-requests">
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.myOpenRequestsLabel')}
                  value={metrics?.myOutboundRequests ?? 0}
                  icon={Send}
                  accent="bg-amber-50 text-amber-600"
                />
              </Link>
            </div>
          </div>

          {/* Activity + side panels */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
                <h3 className="text-base font-medium text-[#111827] mb-4">
                  {t('dataspace.overview.latestActivityTitle')}
                </h3>
                <ActivityFeed
                  activities={auditEventsToActivityFeedItems(
                    (audit ?? []).slice(0, 6)
                  )}
                  isLoading={auditLoading}
                  noActivityLabel={t('dataspace.overview.noActivityYetLabel')}
                  viewAllLabel={t('dataspace.overview.seeAllLabel')}
                  viewAllHref="/dataspace/audit"
                  eventMeta={DATASPACE_EVENT_META}
                />
              </div>
            </div>
            <div className="space-y-4">
              {/* Top shares */}
              <div className="bg-white border border-[#ebe6e8] rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-medium text-[#111827]">
                    {t('dataspace.overview.myTopSharesTitle')}
                  </h3>
                  <Link
                    href="/dataspace/publications"
                    className="text-xs text-primary-700 hover:text-primary-800"
                  >
                    {t('dataspace.overview.allLink')}
                  </Link>
                </div>
                {topShares.length === 0 ? (
                  <EmptyState
                    variant="flat"
                    icon={Package}
                    title={t('dataspace.overview.noSharesYetTitle')}
                    description={t('dataspace.overview.noSharesYetDescription')}
                  />
                ) : (
                  <div className="space-y-2">
                    {topShares.map((p) => (
                      <Link
                        key={p.id}
                        href={`/dataspace/publications/${p.id}`}
                        className="block p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors"
                      >
                        <p className="text-sm font-medium text-[#111827] truncate">
                          {p.dataProductName}
                        </p>
                        <p className="text-xs text-[#6b7280] mt-0.5 flex items-center gap-1.5 min-w-0">
                          <Users className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate">
                            {t(
                              'dataspace.overview.requestsCountWithDataspace',
                              {
                                count: p.requestsCount,
                                dataspaceName: p.dataspaceName,
                              }
                            )}
                          </span>
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Open outgoing */}
              <div className="bg-white border border-[#ebe6e8] rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-medium text-[#111827]">
                    {t('dataspace.overview.myOpenRequestsLabel')}
                  </h3>
                  <Link
                    href="/dataspace/my-requests"
                    className="text-xs text-primary-700 hover:text-primary-800"
                  >
                    {t('dataspace.overview.allLink')}
                  </Link>
                </div>
                {openRequests.length === 0 ? (
                  <EmptyState
                    variant="flat"
                    icon={Send}
                    title={t('dataspace.overview.noOpenRequestsTitle')}
                    description={t(
                      'dataspace.overview.noOpenRequestsDescription'
                    )}
                  />
                ) : (
                  <div className="space-y-2">
                    {openRequests.map((r) => (
                      <Link
                        key={r.id}
                        href="/dataspace/my-requests"
                        className="block p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors"
                      >
                        <p className="text-sm font-medium text-[#111827] truncate">
                          {r.assetName}
                        </p>
                        <p className="text-xs text-[#6b7280] mt-0.5 truncate">
                          {t('dataspace.overview.fromProviderOrg', {
                            providerOrg: r.providerOrg,
                          })}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      <PublishModal
        isOpen={publishOpen}
        onClose={() => setPublishOpen(false)}
      />
    </div>
  );
}
