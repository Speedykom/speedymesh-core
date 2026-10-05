import { useTranslation } from 'react-i18next';
import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { reportGlobalInfo } from '@/common/utils/globalNotificationStore';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import {
  Package,
  Eye,
  EyeOff,
  Plus,
  Check,
  Shield,
  Globe,
  Users,
  CheckCircle2,
  Database,
  ToggleLeft,
  ToggleRight,
  Ban,
  ClipboardCheck,
  Clock,
  XCircle,
  ShieldAlert,
  Pencil,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable from '@/common/components/ui/EntityTable';
import type { Column } from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { formatRelativeTime } from '@/common/utils/datetime';
import {
  usePublications,
  useTenantDataProducts,
  usePolicies,
  useDataspaces,
} from '../hooks';
import type {
  Publication,
  PublicationStatus,
  Visibility,
  PolicyClauseType,
  PolicyTemplate,
} from '../interface';

type FilterKey =
  | 'all'
  | 'pending'
  | 'live'
  | 'unlisted'
  | 'rejected'
  | 'refused'
  | 'revoked';

// Hardcoded here for now — not a shared component.
const PUBLICATION_STATUS_STYLE: Record<
  PublicationStatus,
  { labelKey: string; cls: string; iconBg: string; icon: typeof Clock }
> = {
  // Same visual treatment as PENDING_APPROVAL — from the submitter's own
  // view both stages just read as "still pending."
  PENDING_TEAM_REVIEW: {
    labelKey: 'dataspace.publicationsList.statusPendingApproval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  PENDING_APPROVAL: {
    labelKey: 'dataspace.publicationsList.statusPendingApproval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  // Distinct from the other pending states: this one is back in the
  // drafter's own court, not awaiting anyone else's review.
  CHANGES_REQUESTED: {
    labelKey: 'dataspace.publicationsList.statusChangesRequested',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Pencil,
  },
  APPROVED: {
    labelKey: 'dataspace.publicationsList.statusLive',
    cls: 'bg-primary-50 text-primary-700 border border-primary-200',
    iconBg: 'bg-primary/15',
    icon: CheckCircle2,
  },
  REJECTED: {
    labelKey: 'dataspace.publicationsList.statusRejected',
    cls: 'bg-red-50 text-red-700 border border-red-200',
    iconBg: 'bg-red-100',
    icon: XCircle,
  },
  DATASPACE_REFUSED: {
    labelKey: 'dataspace.publicationsList.statusRefusedByDataspace',
    cls: 'bg-orange-50 text-orange-700 border border-orange-200',
    iconBg: 'bg-orange-100',
    icon: ShieldAlert,
  },
  REVOKED: {
    labelKey: 'dataspace.publicationsList.statusRevoked',
    cls: 'bg-gray-50 text-gray-600 border border-gray-200',
    iconBg: 'bg-gray-200',
    icon: Ban,
  },
};

function PublicationStatusChip({
  status,
  visibility,
}: {
  status: PublicationStatus;
  visibility?: Visibility;
}) {
  const { t } = useTranslation();
  const s = PUBLICATION_STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}
      >
        <span
          className={`inline-flex items-center justify-center rounded-full p-0.5 ${s.iconBg}`}
        >
          <Icon className="h-3 w-3 flex-shrink-0" />
        </span>
        {t(s.labelKey)}
      </span>
      {status === 'APPROVED' && visibility === 'UNLISTED' && (
        <span className="text-[11px] text-[#6b7280] italic">
          {t('dataspace.publicationsList.unlistedTag')}
        </span>
      )}
    </span>
  );
}

const FILTERS: { key: FilterKey; labelKey: string }[] = [
  { key: 'all', labelKey: 'dataspace.publicationsList.filterAll' },
  {
    key: 'pending',
    labelKey: 'dataspace.publicationsList.filterPendingApproval',
  },
  { key: 'live', labelKey: 'dataspace.publicationsList.filterLiveListed' },
  {
    key: 'unlisted',
    labelKey: 'dataspace.publicationsList.filterLiveUnlisted',
  },
  { key: 'rejected', labelKey: 'dataspace.publicationsList.filterRejected' },
  {
    key: 'refused',
    labelKey: 'dataspace.publicationsList.filterRefusedByDataspace',
  },
  { key: 'revoked', labelKey: 'dataspace.publicationsList.filterRevoked' },
];

function matchesSearch(p: Publication, search: string) {
  if (!search) return true;
  const s = search.toLowerCase();
  return (
    p.dataProductName.toLowerCase().includes(s) ||
    p.dataspaceName.toLowerCase().includes(s) ||
    p.assetId.toLowerCase().includes(s)
  );
}

function matchesFilter(p: Publication, key: FilterKey) {
  if (key === 'pending')
    return (
      p.status === 'PENDING_APPROVAL' || p.status === 'PENDING_TEAM_REVIEW'
    );
  if (key === 'live')
    return p.status === 'APPROVED' && p.visibility === 'LISTED';
  if (key === 'unlisted')
    return p.status === 'APPROVED' && p.visibility === 'UNLISTED';
  if (key === 'rejected') return p.status === 'REJECTED';
  if (key === 'refused') return p.status === 'DATASPACE_REFUSED';
  if (key === 'revoked') return p.status === 'REVOKED';
  return true;
}

// Hardcoded here for now — not a shared component. Duplicated in OverviewView.tsx
// and PublicationDetailView.tsx, which also need their own "Share a product" entry point.
function getPublishSteps(t: (key: string) => string): EntityModalStep[] {
  return [
    {
      label: t('dataspace.publicationsList.stepProductLabel'),
      icon: Package,
      title: t('dataspace.publicationsList.stepProductTitle'),
      subtitle: t('dataspace.publicationsList.stepProductSubtitle'),
    },
    {
      label: t('dataspace.publicationsList.stepDataspaceLabel'),
      icon: Globe,
      title: t('dataspace.publicationsList.stepDataspaceTitle'),
      subtitle: t('dataspace.publicationsList.stepDataspaceSubtitle'),
    },
    {
      label: t('dataspace.publicationsList.stepRulesLabel'),
      icon: Shield,
      title: t('dataspace.publicationsList.stepRulesTitle'),
      subtitle: t('dataspace.publicationsList.stepRulesSubtitle'),
    },
    {
      label: t('dataspace.publicationsList.stepReachLabel'),
      icon: Users,
      title: t('dataspace.publicationsList.stepReachTitle'),
      subtitle: t('dataspace.publicationsList.stepReachSubtitle'),
    },
  ];
}

const POLICY_CLAUSE_STYLE: Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string; labelKey: string }
> = {
  permission: {
    icon: Check,
    cls: 'text-primary',
    labelKey: 'dataspace.publicationsList.policyClauseMay',
  },
  prohibition: {
    icon: Ban,
    cls: 'text-red-600',
    labelKey: 'dataspace.publicationsList.policyClauseMustNot',
  },
  duty: {
    icon: ClipboardCheck,
    cls: 'text-amber-600',
    labelKey: 'dataspace.publicationsList.policyClauseMust',
  },
};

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
                  className="flex items-start gap-2 text-xs text-[#374151]"
                >
                  <Icon className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`} />
                  <span>
                    <span className={`font-medium ${cls}`}>{t(labelKey)}</span>{' '}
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
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  const { data: dataProducts } = useTenantDataProducts();
  const { data: policies } = usePolicies();
  const { data: dataspaces } = useDataspaces();

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [dataProductId, setDataProductId] = useState<string | undefined>();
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

  const publishSteps = useMemo(() => getPublishSteps(t), [t]);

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
    goToStep(Math.min(publishSteps.length - 1, currentStep + 1));

  const handleClose = () => {
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setDataProductId(undefined);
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
        title={t('dataspace.publicationsList.shareModalTitle')}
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
            {t('dataspace.publicationsList.submittedForApprovalTitle')}
          </h3>
          <p className="text-[15px] text-[#6b7280] max-w-md leading-7">
            {t('dataspace.publicationsList.submittedForApprovalPrefix')}{' '}
            <span className="font-medium text-[#374151]">
              {selectedDp?.name}
            </span>{' '}
            {t('dataspace.publicationsList.submittedForApprovalTo')}{' '}
            <span className="font-medium text-[#374151]">
              {selectedDataspace?.name}
            </span>{' '}
            {t('dataspace.publicationsList.submittedForApprovalSuffix')}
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
              {t('dataspace.publicationsList.viewMySharesButton')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSubmitted(false);
                setCurrentStep(0);
                setVisitedSteps(new Set([0]));
                setDataProductId(undefined);
                setDataspaceId(undefined);
                setPolicyId(undefined);
                setManualReview(false);
                setSearch('');
              }}
            >
              {t('dataspace.publicationsList.publishAnotherButton')}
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
      title={t('dataspace.publicationsList.shareModalTitle')}
      subtitle={t('dataspace.publicationsList.shareModalSubtitle')}
      steps={publishSteps}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={goToStep}
      onPrevious={onPrevious}
      onNext={onNext}
      onSubmit={submit}
      nextLabel={t('dataspace.publicationsList.continueButton')}
      submitLabel={t('dataspace.publicationsList.submitForApprovalButton')}
      data-testid="publish-wizard-modal"
    >
      {/* ── STEP 1 — Product ── */}
      {currentStep === 0 && (
        <div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t(
              'dataspace.publicationsList.searchDataProductsPlaceholder'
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
                      {t('dataspace.publicationsList.memberOrgsCount', {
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
                    t('dataspace.publicationsList.policyRequestToast')
                  )
                }
                className="text-xs text-primary-700 hover:text-primary-800 underline"
              >
                {t('dataspace.publicationsList.requestNewPolicyButton')}
              </button>
            </div>
          </div>

          <div>
            {selectedPolicy ? (
              <div>
                <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
                  {t('dataspace.publicationsList.policyObligationsLabel')}
                </p>
                <PolicyPreview policy={selectedPolicy} />
              </div>
            ) : (
              <div className="h-full min-h-[160px] rounded-[10px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Shield className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  {t('dataspace.publicationsList.selectPolicyPlaceholder')}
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
                {t('dataspace.publicationsList.visibilityInCatalogueLabel')}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    val: 'LISTED' as const,
                    Icon: Eye,
                    title: t(
                      'dataspace.publicationsList.visibilityListedTitle'
                    ),
                    desc: t('dataspace.publicationsList.visibilityListedDesc'),
                  },
                  {
                    val: 'UNLISTED' as const,
                    Icon: EyeOff,
                    title: t(
                      'dataspace.publicationsList.visibilityUnlistedTitle'
                    ),
                    desc: t(
                      'dataspace.publicationsList.visibilityUnlistedDesc'
                    ),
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
                    {t('dataspace.publicationsList.reviewEachRequestLabel')}
                  </p>
                  <p className="text-xs text-[#6b7280] mt-1.5 leading-5">
                    {t('dataspace.publicationsList.reviewEachRequestDesc')}
                  </p>
                </div>
                <button
                  onClick={() => setManualReview((v) => !v)}
                  className="flex-shrink-0 mt-0.5 text-primary hover:text-primary-hover transition-colors"
                  aria-label={
                    manualReview
                      ? t('dataspace.publicationsList.turnOffManualReviewAria')
                      : t('dataspace.publicationsList.turnOnManualReviewAria')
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
              {t('dataspace.publicationsList.whatOthersWillSeeLabel')}
            </p>
            {selectedDp && selectedDataspace ? (
              <div className="bg-gray-50 rounded-[12px] border border-dashed border-[#e5e7eb] p-5">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                    <Database className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-[#9ca3af]">
                      {t('dataspace.publicationsList.yourOrganizationLabel')}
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
                          {t('dataspace.publicationsList.noPolicySelected')}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-sm text-[#6b7280]">
                    {visibility === 'LISTED' ? (
                      <>
                        <Eye className="w-4 h-4 flex-shrink-0" />
                        <span>
                          {t(
                            'dataspace.publicationsList.visibilityListedPreview'
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-4 h-4 flex-shrink-0" />
                        <span>
                          {t(
                            'dataspace.publicationsList.visibilityUnlistedPreview'
                          )}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-xs text-[#9ca3af] mt-4 pt-3 border-t border-[#e5e7eb]">
                  {t('dataspace.publicationsList.nothingGoesLiveNotice')}
                </p>
              </div>
            ) : (
              <div className="h-full min-h-[200px] rounded-[12px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Database className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  {t(
                    'dataspace.publicationsList.completeEarlierStepsPlaceholder'
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </EntityModal>
  );
}

export default function PublicationsListView() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isLoading } = usePublications();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState(false);

  // Shows the cancellation confirmation here after PublicationDetailView
  // redirects back, since that page is unmounting right as the action
  // completes and can't show it itself.
  useEffect(() => {
    if (router.query.cancelled) {
      setCancelledNotice(true);
      const rest = { ...router.query };
      delete rest.cancelled;
      router.replace({ pathname: router.pathname, query: rest }, undefined, {
        shallow: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.cancelled]);

  useEffect(() => {
    const q = router.query.status;
    if (q === 'live') setFilter('live');
    else if (q === 'pending') setFilter('pending');
    else if (q === 'revoked') setFilter('revoked');
    else if (q === 'rejected') setFilter('rejected');
    else if (q === 'refused') setFilter('refused');
    else if (q === 'unlisted') setFilter('unlisted');
  }, [router.query.status]);

  const filtered = useMemo(() => {
    const list = data ?? [];
    return list.filter(
      (p) => matchesFilter(p, filter) && matchesSearch(p, search)
    );
  }, [data, filter, search]);

  // Counts reflect the current search term but not the currently selected
  // status filter, so every option shows how many results it would surface.
  const filterCounts = useMemo(() => {
    const searched = (data ?? []).filter((p) => matchesSearch(p, search));
    return Object.fromEntries(
      FILTERS.map((f) => [
        f.key,
        searched.filter((p) => matchesFilter(p, f.key)).length,
      ])
    ) as Record<FilterKey, number>;
  }, [data, search]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.publicationsList.pageTitle')}
        subtitle={t('dataspace.publicationsList.pageSubtitle')}
        action={
          <Button
            variant="primary"
            size="md"
            icon={Plus}
            onClick={() => setPublishOpen(true)}
          >
            {t('dataspace.publicationsList.shareProductButton')}
          </Button>
        }
        className="mb-0"
      />

      {/* Toolbar: search + filter */}
      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t(
            'dataspace.publicationsList.searchPublicationsPlaceholder'
          )}
          className="flex-1"
        />
        <FilterPanel
          label={t('dataspace.publicationsList.filtersLabel')}
          clearLabel={t('dataspace.publicationsList.clearAllLabel')}
          activeCount={filter !== 'all' ? 1 : 0}
          onClear={() => setFilter('all')}
          sections={[
            {
              type: 'radio-list',
              label: t('dataspace.publicationsList.statusFilterSectionLabel'),
              value: filter,
              onChange: (v) => setFilter(v as FilterKey),
              options: FILTERS.map((f) => ({
                value: f.key,
                label: t(f.labelKey),
                count: filterCounts[f.key],
              })),
            },
          ]}
        />
      </div>

      <EntityTable<Publication>
        rowKey={(p) => p.id}
        rows={filtered}
        isLoading={isLoading}
        loadingState={<PageLoader />}
        emptyState={
          <EmptyState
            icon={Package}
            title={
              search
                ? t('dataspace.publicationsList.noSharesMatchSearch', {
                    search,
                  })
                : (data ?? []).length === 0
                  ? t('dataspace.publicationsList.noSharesYet')
                  : t('dataspace.publicationsList.noSharesMatchFilters')
            }
            description={
              (data ?? []).length === 0 && !search && filter === 'all'
                ? t('dataspace.publicationsList.publishToSeeHereDesc')
                : t('dataspace.publicationsList.adjustSearchOrFilterDesc')
            }
          />
        }
        columns={
          [
            {
              key: 'asset',
              header: t('dataspace.publicationsList.assetColumnHeader'),
              mobilePrimary: true,
              render: (p) => (
                <div>
                  <p className="text-[15px] font-semibold text-[#0b0b0b] truncate">
                    {p.dataProductName}
                  </p>
                  <p className="text-xs text-[#6b7280] mt-0.5 truncate">
                    {p.assetId} · {p.dataProductDomain}
                  </p>
                </div>
              ),
            },
            {
              key: 'dataspace',
              header: t('dataspace.publicationsList.dataspaceColumnHeader'),
              render: (p) => (
                <span className="text-sm text-[#374151] truncate block">
                  {p.dataspaceName}
                </span>
              ),
            },
            {
              key: 'status',
              header: t('dataspace.publicationsList.statusColumnHeader'),
              render: (p) => (
                <PublicationStatusChip
                  status={p.status}
                  visibility={p.visibility}
                />
              ),
            },
            {
              key: 'requests',
              header: t('dataspace.publicationsList.requestsColumnHeader'),
              render: (p) => (
                <span className="text-sm text-[#374151]">
                  {p.requestsCount}
                </span>
              ),
            },
            {
              key: 'activity',
              header: t('dataspace.publicationsList.lastActivityColumnHeader'),
              render: (p) => (
                <span className="text-sm text-[#6b7280]">
                  {formatRelativeTime(p.lastActivityAt)}
                </span>
              ),
            },
            {
              key: 'action',
              header: '',
              mobileHideLabel: true,
              render: (p) => (
                <div className="flex justify-end">
                  <Link
                    href={`/dataspace/publications/${p.id}`}
                    className="inline-flex items-center gap-1.5 text-[12px] font-medium h-[30px] px-3 rounded-[8px] border border-[#e5e7eb] text-[#374151] hover:bg-gray-50 hover:border-primary/40"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {t('dataspace.publicationsList.viewLink')}
                  </Link>
                </div>
              ),
            },
          ] satisfies Column<Publication>[]
        }
      />

      <PublishModal
        isOpen={publishOpen}
        onClose={() => setPublishOpen(false)}
      />

      {cancelledNotice && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('dataspace.publicationDetail.cancelSuccessTitle')}
          message={t('dataspace.publicationDetail.cancelSubmissionToast')}
          confirmLabel={t('buttons.close')}
          onClose={() => setCancelledNotice(false)}
        />
      )}
    </div>
  );
}
