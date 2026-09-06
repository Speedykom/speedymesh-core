import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { toast } from 'react-toastify';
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
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { SearchInput } from '@/common/components/ui/SearchInput';
import EntityTable from '@/common/components/ui/EntityTable';
import type { Column } from '@/common/components/ui/EntityTable';
import Tabs from '@/common/components/ui/Tabs';
import Button from '@/common/components/ui/Button';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import { formatRelativeTime } from '@/common/utils/datetime';
import {
  usePublications,
  useDataspaceTabs,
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

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending approval' },
  { key: 'live', label: 'Live (listed)' },
  { key: 'unlisted', label: 'Live (unlisted)' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'refused', label: 'Refused by dataspace' },
  { key: 'revoked', label: 'Revoked' },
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
  if (key === 'pending') return p.status === 'PENDING_APPROVAL';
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

const POLICY_CLAUSE_STYLE: Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string; label: string }
> = {
  permission: { icon: Check, cls: 'text-primary', label: 'May' },
  prohibition: { icon: Ban, cls: 'text-red-600', label: 'Must not' },
  duty: { icon: ClipboardCheck, cls: 'text-amber-600', label: 'Must' },
};

function PolicyPreview({ policy }: { policy: PolicyTemplate }) {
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
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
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
                setDataProductId(undefined);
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
                <PolicyPreview policy={selectedPolicy} />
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

export default function PublicationsListView() {
  const router = useRouter();
  const { data, isLoading } = usePublications();
  const dsTabs = useDataspaceTabs();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [publishOpen, setPublishOpen] = useState(false);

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
        title="My shares"
        subtitle="Every data product you've offered to a dataspace, in every stage."
        action={
          <Button
            variant="primary"
            size="md"
            icon={Plus}
            onClick={() => setPublishOpen(true)}
          >
            Share a product
          </Button>
        }
        className="mb-0"
      />
      {dsTabs && <Tabs {...dsTabs} className="mb-0" />}

      {/* Toolbar: search + filter */}
      <div className="flex items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search publications…"
          className="flex-1"
        />
        <FilterPanel
          label="Filters"
          clearLabel="Clear all"
          activeCount={filter !== 'all' ? 1 : 0}
          onClear={() => setFilter('all')}
          sections={[
            {
              type: 'radio-list',
              label: 'Status',
              value: filter,
              onChange: (v) => setFilter(v as FilterKey),
              options: FILTERS.map((f) => ({
                value: f.key,
                label: f.label,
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
                ? `No shares match "${search}".`
                : (data ?? []).length === 0
                  ? 'No shares yet'
                  : 'No shares match your filters'
            }
            description={
              (data ?? []).length === 0 && !search && filter === 'all'
                ? 'Publish a data product to a dataspace to see it here.'
                : 'Try adjusting your search or filter criteria.'
            }
          />
        }
        columns={
          [
            {
              key: 'asset',
              header: 'Asset',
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
              header: 'Dataspace',
              render: (p) => (
                <span className="text-sm text-[#374151] truncate block">
                  {p.dataspaceName}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (p) => (
                <PublicationStatusChip
                  status={p.status}
                  visibility={p.visibility}
                />
              ),
            },
            {
              key: 'requests',
              header: 'Requests',
              render: (p) => (
                <span className="text-sm text-[#374151]">
                  {p.requestsCount}
                </span>
              ),
            },
            {
              key: 'activity',
              header: 'Last activity',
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
                    View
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
    </div>
  );
}
