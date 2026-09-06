import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Ban,
  RefreshCw,
  Eye,
  EyeOff,
  Pencil,
  Package,
  Shield,
  Check,
  ClipboardCheck,
  Download,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  FileSignature,
  Globe,
  Users,
  Database,
  ToggleLeft,
  ToggleRight,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { toast } from 'react-toastify';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityTable from '@/common/components/ui/EntityTable';
import Button from '@/common/components/ui/Button';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import Tabs from '@/common/components/ui/Tabs';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { formatDateTime } from '@/common/utils/datetime';
import {
  usePublication,
  useTransfers,
  useAudit,
  usePolicies,
  useTenantDataProducts,
  useDataspaces,
} from '../hooks';
import type {
  PublicationStatus,
  Visibility,
  TransferStatus,
  PolicyClauseType,
  PolicyTemplate,
  AuditEvent,
  AuditEventType,
} from '../interface';

type Tab = 'overview' | 'requests' | 'audit';

// Hardcoded here for now — not shared components.
const PUBLICATION_STATUS_STYLE: Record<
  PublicationStatus,
  { label: string; cls: string; iconBg: string; icon: typeof Clock }
> = {
  PENDING_APPROVAL: {
    label: 'Pending approval',
    cls: 'bg-amber-50 text-amber-700 border border-amber-200',
    iconBg: 'bg-amber-100',
    icon: Clock,
  },
  APPROVED: {
    label: 'Live',
    cls: 'bg-primary-50 text-primary-700 border border-primary-200',
    iconBg: 'bg-primary/15',
    icon: CheckCircle2,
  },
  REJECTED: {
    label: 'Rejected',
    cls: 'bg-red-50 text-red-700 border border-red-200',
    iconBg: 'bg-red-100',
    icon: XCircle,
  },
  DATASPACE_REFUSED: {
    label: 'Refused by dataspace',
    cls: 'bg-orange-50 text-orange-700 border border-orange-200',
    iconBg: 'bg-orange-100',
    icon: ShieldAlert,
  },
  REVOKED: {
    label: 'Revoked',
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
        {s.label}
      </span>
      {status === 'APPROVED' && visibility === 'UNLISTED' && (
        <span className="text-[11px] text-[#6b7280] italic">unlisted</span>
      )}
    </span>
  );
}

const TRANSFER_STATUS_STYLE: Record<
  TransferStatus,
  { label: string; cls: string; iconBg: string; icon: typeof Clock }
> = {
  REQUESTED: {
    label: 'Awaiting your review',
    cls: 'bg-blue-50 text-blue-700 border border-blue-200',
    iconBg: 'bg-blue-100',
    icon: Clock,
  },
  AWAITING_DELIVERY: {
    label: 'Approved',
    cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    iconBg: 'bg-emerald-100',
    icon: CheckCircle2,
  },
  DECLINED: {
    label: 'Declined',
    cls: 'bg-gray-50 text-gray-600 border border-gray-200',
    iconBg: 'bg-gray-200',
    icon: Ban,
  },
  ERROR: {
    label: 'Error',
    cls: 'bg-red-50 text-red-700 border border-red-200',
    iconBg: 'bg-red-100',
    icon: AlertCircle,
  },
};

function TransferStatusChip({ status }: { status: TransferStatus }) {
  const s = TRANSFER_STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.cls}`}
    >
      <span
        className={`inline-flex items-center justify-center rounded-full p-0.5 ${s.iconBg}`}
      >
        <Icon className="h-3 w-3 flex-shrink-0" />
      </span>
      {s.label}
    </span>
  );
}

const POLICY_CLAUSE_STYLE: Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string; label: string }
> = {
  permission: { icon: Check, cls: 'text-primary', label: 'May' },
  prohibition: { icon: Ban, cls: 'text-red-600', label: 'Must not' },
  duty: { icon: ClipboardCheck, cls: 'text-amber-600', label: 'Must' },
};

function PolicySummary({ policy }: { policy: PolicyTemplate }) {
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
              const { icon: Icon, cls, label } = POLICY_CLAUSE_STYLE[c.type];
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

// Hardcoded here for now — not a shared component. Duplicated in OverviewView.tsx
// and PublicationsListView.tsx, which also need their own "Share a product" entry point.
const PUBLISH_STEPS: EntityModalStep[] = [
  {
    label: 'Product',
    icon: Package,
    title: 'Choose what to share',
    subtitle:
      'Pick one of your existing data products. External members will see its name, description, and output port.',
  },
  {
    label: 'Dataspace',
    icon: Globe,
    title: 'Choose the dataspace',
    subtitle:
      'Select which dataspace to publish into. This determines which member organizations can discover and request your data product.',
  },
  {
    label: 'Rules',
    icon: Shield,
    title: 'Choose the rules',
    subtitle:
      "You're setting the contract policy — pick one that governs how recipients may use this asset.",
  },
  {
    label: 'Reach',
    icon: Users,
    title: 'Reach & review',
    subtitle:
      "You're setting the access policy — set visibility and whether you want to personally approve each incoming request.",
  },
];

function PublishWizardPolicyPreview({ policy }: { policy: PolicyTemplate }) {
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
              const { icon: Icon, cls, label } = POLICY_CLAUSE_STYLE[c.type];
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
  const router = useRouter();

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
    toast.success('Publication submitted for approval.');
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
        title="Share a data product"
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
            Submitted for approval
          </h3>
          <p className="text-[15px] text-[#6b7280] max-w-md leading-7">
            Your publication of{' '}
            <span className="font-medium text-[#374151]">
              {selectedDp?.name}
            </span>{' '}
            to{' '}
            <span className="font-medium text-[#374151]">
              {selectedDataspace?.name}
            </span>{' '}
            is pending review. An approver in your organization will approve it
            shortly.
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
              View my shares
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
              Publish another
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
      title="Share a data product"
      subtitle="Offer a data product you own to a dataspace, under governed rules."
      steps={PUBLISH_STEPS}
      currentStep={currentStep}
      visitedSteps={visitedSteps}
      isStepValid={isStepValid}
      onStepClick={goToStep}
      onPrevious={onPrevious}
      onNext={onNext}
      onSubmit={submit}
      nextLabel="Continue"
      submitLabel="Submit for approval"
      data-testid="publish-wizard-modal"
    >
      {/* ── STEP 1 — Product ── */}
      {currentStep === 0 && (
        <div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search your data products…"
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
                      {d.memberCount} member orgs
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
                  toast.info(
                    'A policy request would be sent to your governance team.'
                  )
                }
                className="text-xs text-primary-700 hover:text-primary-800 underline"
              >
                None of these fit? Request a new policy.
              </button>
            </div>
          </div>

          <div>
            {selectedPolicy ? (
              <div>
                <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider mb-3">
                  Policy obligations
                </p>
                <PublishWizardPolicyPreview policy={selectedPolicy} />
              </div>
            ) : (
              <div className="h-full min-h-[160px] rounded-[10px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Shield className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  Select a policy to see its obligations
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
                Visibility in catalogue
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    val: 'LISTED' as const,
                    Icon: Eye,
                    title: 'Listed',
                    desc: 'Shown in the catalogue — any member can discover it.',
                  },
                  {
                    val: 'UNLISTED' as const,
                    Icon: EyeOff,
                    title: 'Unlisted',
                    desc: 'Hidden from browse — accessible only via direct link.',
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
                    Review each request myself
                  </p>
                  <p className="text-xs text-[#6b7280] mt-1.5 leading-5">
                    When on, you approve or decline every incoming request
                    before access is granted. When off, requests are handled
                    automatically per the policy.
                  </p>
                </div>
                <button
                  onClick={() => setManualReview((v) => !v)}
                  className="flex-shrink-0 mt-0.5 text-primary hover:text-primary-hover transition-colors"
                  aria-label={
                    manualReview
                      ? 'Turn off manual review'
                      : 'Turn on manual review'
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
              What others will see
            </p>
            {selectedDp && selectedDataspace ? (
              <div className="bg-gray-50 rounded-[12px] border border-dashed border-[#e5e7eb] p-5">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                    <Database className="w-5 h-5 text-primary" />
                  </div>
                  <div>
                    <p className="text-xs text-[#9ca3af]">Your organization</p>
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
                          No policy selected
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 text-sm text-[#6b7280]">
                    {visibility === 'LISTED' ? (
                      <>
                        <Eye className="w-4 h-4 flex-shrink-0" />
                        <span>Listed — discoverable in catalogue</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-4 h-4 flex-shrink-0" />
                        <span>Unlisted — direct link only</span>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-xs text-[#9ca3af] mt-4 pt-3 border-t border-[#e5e7eb]">
                  Nothing goes live until an approver in your org gives
                  approval.
                </p>
              </div>
            ) : (
              <div className="h-full min-h-[200px] rounded-[12px] border-2 border-dashed border-[#e5e7eb] flex flex-col items-center justify-center text-center p-6">
                <Database className="w-8 h-8 text-[#d1d5db] mb-3" />
                <p className="text-sm text-[#9ca3af]">
                  Complete earlier steps to see the preview
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </EntityModal>
  );
}

export default function PublicationDetailView() {
  const router = useRouter();
  const { id } = router.query;
  const pubId = typeof id === 'string' ? id : undefined;

  const { data: publication, isLoading } = usePublication(pubId);
  const { data: transfers } = useTransfers(pubId);
  const { data: audit, isLoading: auditLoading } = useAudit(pubId);
  const { data: policies } = usePolicies();

  const [tab, setTab] = useState<Tab>('overview');
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [republishOpen, setRepublishOpen] = useState(false);

  const policy = useMemo(
    () => policies?.find((p) => p.id === publication?.policyId),
    [policies, publication]
  );

  useSetLastBreadcrumb(publication?.dataProductName);

  if (isLoading) {
    return <PageLoader />;
  }
  if (!publication) {
    return (
      <div className="text-center py-24 text-[#6b7280]">
        Publication not found.
      </div>
    );
  }

  const canRevoke = publication.status === 'APPROVED';
  const canRepublish =
    publication.status === 'REVOKED' ||
    publication.status === 'REJECTED' ||
    publication.status === 'DATASPACE_REFUSED';
  const canEdit = publication.status === 'PENDING_APPROVAL';

  const handleRevoke = () => {
    setRevokeOpen(false);
    toast.success(
      'Publication revoked. Existing agreements and delivered data are unaffected.'
    );
  };
  const handleVisibility = () => {
    setVisibilityOpen(false);
    toast.success(
      publication.visibility === 'LISTED'
        ? 'Publication is now unlisted — it will no longer appear in the catalogue.'
        : 'Publication is now listed — visible in the catalogue.'
    );
  };
  const handleCancel = () => {
    setCancelOpen(false);
    toast.success('Publication submission cancelled.');
    router.push('/dataspace/publications');
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11px] font-medium border bg-primary/10 text-primary-700 border-primary/20">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          Sharing
        </span>
        <span className="text-[13px] text-[#6b7280]">
          A data product you've offered to a dataspace
        </span>
      </div>

      <PageHeading
        title={publication.dataProductName}
        subtitle={
          <span className="inline-flex items-center gap-2">
            <PublicationStatusChip
              status={publication.status}
              visibility={publication.visibility}
            />
            <span className="text-[#6b7280]">
              in{' '}
              <span className="font-medium text-[#374151]">
                {publication.dataspaceName}
              </span>{' '}
              · asset {publication.assetId}
            </span>
          </span>
        }
        action={
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <>
                <Button
                  variant="neutral"
                  size="md"
                  icon={Pencil}
                  onClick={() => toast.info('Edit wizard would open here.')}
                >
                  Edit
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  onClick={() => setCancelOpen(true)}
                >
                  Cancel submission
                </Button>
              </>
            )}
            {canRevoke && (
              <>
                <Button
                  variant="neutral"
                  size="md"
                  icon={publication.visibility === 'LISTED' ? EyeOff : Eye}
                  onClick={() => setVisibilityOpen(true)}
                >
                  {publication.visibility === 'LISTED'
                    ? 'Make unlisted'
                    : 'Make listed'}
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  icon={Ban}
                  onClick={() => setRevokeOpen(true)}
                >
                  Revoke
                </Button>
              </>
            )}
            {canRepublish && (
              <Button
                variant="primary"
                size="md"
                icon={RefreshCw}
                onClick={() => setRepublishOpen(true)}
              >
                Republish
              </Button>
            )}
          </div>
        }
      />

      {publication.status === 'REJECTED' && publication.rejectedReason && (
        <div className="bg-red-50 border border-red-200 rounded-[12px] p-4 mb-6">
          <p className="text-sm font-medium text-red-900 mb-1">
            Approval rejected
          </p>
          <p className="text-sm text-red-800">{publication.rejectedReason}</p>
        </div>
      )}

      {publication.status === 'DATASPACE_REFUSED' &&
        publication.dataspaceRefusedReason && (
          <div className="bg-orange-50 border border-orange-200 rounded-[12px] p-4 mb-6">
            <p className="text-sm font-medium text-orange-900 mb-1">
              Refused by the dataspace after approval
            </p>
            <p className="text-sm text-orange-800">
              {publication.dataspaceRefusedReason}
            </p>
          </div>
        )}

      {/* Sub-tabs (inner) */}
      <Tabs<Tab>
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'requests', label: 'Requests', count: transfers?.length },
          { key: 'audit', label: 'Audit' },
        ]}
        activeKey={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Asset details */}
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                Asset details
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">
                    Source data product
                  </p>
                  <Link
                    href={`/data-products/${publication.dataProductId}`}
                    className="text-sm text-primary-700 hover:text-primary-800 font-medium inline-flex items-center gap-1 min-w-0"
                  >
                    <Package className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="truncate">
                      {publication.dataProductName}
                    </span>
                  </Link>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">Domain</p>
                  <p className="text-sm text-[#111827] truncate">
                    {publication.dataProductDomain}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">Output port</p>
                  <p className="text-sm text-[#111827] font-mono break-all">
                    {publication.outputPort}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#6b7280] mb-1">Dataspace</p>
                  <p className="text-sm text-[#111827] truncate">
                    {publication.dataspaceName}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-xs text-[#6b7280] mb-1">Description</p>
                  <p className="text-sm text-[#374151] leading-6">
                    {publication.description}
                  </p>
                </div>
              </div>
            </div>

            {/* Policy */}
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                Governing policy
              </h3>
              {policy && <PolicySummary policy={policy} />}
            </div>
          </div>

          {/* Right column — timeline of state changes */}
          <div className="space-y-6">
            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                Timeline
              </h3>
              <ol className="space-y-4 text-sm">
                <li>
                  <p className="text-xs text-[#6b7280]">Submitted</p>
                  <p className="text-[#111827]">
                    {formatDateTime(publication.submittedAt)}
                  </p>
                  <p className="text-xs text-[#6b7280]">
                    by {publication.submittedBy}
                  </p>
                </li>
                {publication.approvedAt && (
                  <li>
                    <p className="text-xs text-[#6b7280]">Approved</p>
                    <p className="text-[#111827]">
                      {formatDateTime(publication.approvedAt)}
                    </p>
                    <p className="text-xs text-[#6b7280]">
                      by {publication.approvedBy}
                    </p>
                  </li>
                )}
                {publication.revokedAt && (
                  <li>
                    <p className="text-xs text-[#6b7280]">Revoked</p>
                    <p className="text-[#111827]">
                      {formatDateTime(publication.revokedAt)}
                    </p>
                  </li>
                )}
              </ol>
            </div>

            <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
              <h3 className="text-base font-medium text-[#111827] mb-4">
                Traffic
              </h3>
              <div className="flex justify-between mb-3">
                <span className="text-sm text-[#6b7280]">Catalogue views</span>
                <span className="text-sm font-medium text-[#111827]">
                  {publication.viewsCount}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-[#6b7280]">Requests</span>
                <span className="text-sm font-medium text-[#111827]">
                  {publication.requestsCount}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'requests' && (
        <div className="bg-white border border-[#ebe6e8] rounded-lg overflow-hidden">
          <EntityTable
            bare
            rowKey={(t) => t.id}
            rows={transfers ?? []}
            emptyState={
              <div className="py-16 text-center text-[#6b7280]">
                No requests yet on this publication.
              </div>
            }
            columns={[
              {
                key: 'org',
                header: 'Requesting org',
                mobilePrimary: true,
                render: (t) => (
                  <div>
                    <p className="text-[15px] font-semibold text-[#0b0b0b] truncate">
                      {t.requesterOrg}
                    </p>
                    <p className="text-xs text-[#6b7280] font-mono mt-0.5 truncate">
                      {t.requesterDid}
                    </p>
                  </div>
                ),
              },
              {
                key: 'agreement',
                header: 'Agreement',
                render: (t) => (
                  <span className="text-sm text-[#374151] font-mono truncate block">
                    {t.agreementId}
                  </span>
                ),
              },
              {
                key: 'requested',
                header: 'Requested',
                render: (t) => (
                  <span className="text-sm text-[#6b7280]">
                    {formatDateTime(t.requestedAt)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Request status',
                render: (t) => <TransferStatusChip status={t.status} />,
              },
            ]}
          />
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
          <h3 className="text-base font-medium text-[#111827] mb-4">
            Audit trail for this publication
          </h3>
          <ActivityFeed
            activities={auditEventsToActivityFeedItems(audit ?? [])}
            isLoading={auditLoading}
            noActivityLabel="No audit events yet for this publication."
            eventMeta={DATASPACE_EVENT_META}
          />
        </div>
      )}

      <PublishModal
        isOpen={republishOpen}
        onClose={() => setRepublishOpen(false)}
        preselectedProductId={publication.dataProductId}
      />

      {/* Confirm modals */}
      {revokeOpen && (
        <ConfirmationModal
          onClose={() => setRevokeOpen(false)}
          variant="danger"
          title="Revoke this publication?"
          message="Revoking withdraws this asset from the dataspace catalogue and stops all future and in-flight transfers. Existing agreements are not deleted — they are immutable — and data already delivered cannot be recalled. You can republish later."
          confirmLabel="Revoke publication"
          cancelLabel="Cancel"
          onConfirm={handleRevoke}
        />
      )}
      {visibilityOpen && (
        <ConfirmationModal
          onClose={() => setVisibilityOpen(false)}
          variant="warning"
          title={
            publication.visibility === 'LISTED'
              ? 'Make this publication unlisted?'
              : 'Make this publication listed?'
          }
          message={
            publication.visibility === 'LISTED'
              ? 'Unlisted publications remain accessible via direct link and existing agreements, but stop appearing in the dataspace catalogue.'
              : 'Listed publications appear in the dataspace catalogue and are discoverable by other organizations.'
          }
          confirmLabel="Confirm"
          cancelLabel="Cancel"
          onConfirm={handleVisibility}
        />
      )}
      {cancelOpen && (
        <ConfirmationModal
          onClose={() => setCancelOpen(false)}
          variant="danger"
          title="Cancel this submission?"
          message="This publication will be withdrawn from the approval queue. You can start a new submission at any time."
          confirmLabel="Cancel submission"
          cancelLabel="Keep it"
          onConfirm={handleCancel}
        />
      )}
    </div>
  );
}
