import { useState, useMemo } from 'react';
import { useRouter } from 'next/router';
import {
  Check,
  Package,
  Shield,
  Globe,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Users,
  ToggleLeft,
  ToggleRight,
  Ban,
  ClipboardCheck,
} from 'lucide-react';
import { toast } from 'react-toastify';
import PageHeading from '@/common/components/ui/PageHeading';
import Tabs from '@/common/components/ui/Tabs';
import Button from '@/common/components/ui/Button';
import { SearchInput } from '@/common/components/ui/SearchInput';
import {
  EntityModal,
  type EntityModalStep,
} from '@/common/components/ui/EntityModal';
import {
  useTenantDataProducts,
  usePolicies,
  useDataspaces,
  useDataspaceTabs,
} from '../hooks';
import type { PolicyClauseType, PolicyTemplate } from '../interface';

// Hardcoded here for now — not a shared component.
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

const STEPS: EntityModalStep[] = [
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
      'Select which dataspace to publish into. The dataspace determines which member organizations can discover and request your data product.',
  },
  {
    label: 'Rules',
    icon: Shield,
    title: 'Choose the rules',
    subtitle:
      'Pick a policy template that will govern how recipients may use this asset.',
  },
  {
    label: 'Reach',
    icon: Users,
    title: 'Reach & review',
    subtitle:
      'Set how visible your publication is and whether you want to personally approve each incoming access request.',
  },
];

export default function PublishWizardView() {
  const router = useRouter();
  const preselectedDpId =
    typeof router.query.from === 'string' ? router.query.from : undefined;

  const { data: dataProducts } = useTenantDataProducts();
  const { data: policies } = usePolicies();
  const { data: dataspaces } = useDataspaces();
  const dsTabs = useDataspaceTabs();

  const [currentStep, setCurrentStep] = useState(0);
  const [visitedSteps, setVisitedSteps] = useState<Set<number>>(new Set([0]));
  const [dataProductId, setDataProductId] = useState<string | undefined>(
    preselectedDpId
  );
  const [dataspaceId, setDataspaceId] = useState<string | undefined>(undefined);
  const [policyId, setPolicyId] = useState<string | undefined>(undefined);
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
  const onNext = () => goToStep(Math.min(STEPS.length - 1, currentStep + 1));

  const goToMyShares = () => router.push('/dataspace/publications');

  const submit = () => {
    setSubmitted(true);
    toast.success('Publication submitted for approval.');
  };

  const reset = () => {
    setCurrentStep(0);
    setVisitedSteps(new Set([0]));
    setDataProductId(preselectedDpId);
    setDataspaceId(undefined);
    setPolicyId(undefined);
    setVisibility('LISTED');
    setManualReview(false);
    setSearch('');
    setSubmitted(false);
  };

  const filteredDps = (dataProducts ?? []).filter(
    (d) => !search || d.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <span className="inline-flex items-center gap-1.5 rounded-[6px] px-2 py-0.5 text-[11px] font-medium border bg-primary/10 text-primary-700 border-primary/20">
          <span className="w-1.5 h-1.5 rounded-full bg-primary" />
          Sharing
        </span>
        <span className="text-[13px] text-[#6b7280]">
          You're offering one of your data products to a dataspace
        </span>
      </div>

      <PageHeading
        title="Share a data product"
        subtitle="Offer a data product you own to a dataspace, under governed rules."
      />

      {dsTabs && <Tabs {...dsTabs} />}

      {submitted ? (
        <EntityModal
          isOpen
          onClose={goToMyShares}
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
              is pending review. An approver in your organization will approve
              it shortly.
            </p>
            <div className="flex gap-3 mt-10">
              <Button variant="neutral" size="sm" onClick={goToMyShares}>
                View my shares
              </Button>
              <Button variant="primary" size="sm" onClick={reset}>
                Publish another
              </Button>
            </div>
          </div>
        </EntityModal>
      ) : (
        <EntityModal
          isOpen
          onClose={goToMyShares}
          title="Share a data product"
          subtitle="Offer a data product you own to a dataspace, under governed rules."
          steps={STEPS}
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
          {/* STEP 1 — Product */}
          {currentStep === 0 && (
            <div>
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search your data products…"
                className="mb-4"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
                {filteredDps.map((d) => {
                  const selected = d.id === dataProductId;
                  return (
                    <button
                      key={d.id}
                      onClick={() => setDataProductId(d.id)}
                      className={`text-left p-4 rounded-[12px] border-2 transition-colors ${
                        selected
                          ? 'border-primary bg-primary-50/50'
                          : 'border-[#e5e7eb] hover:border-gray-400'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                          <Package className="w-4 h-4 text-primary" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[#111827]">
                            {d.name}
                          </p>
                          <p className="text-xs text-[#6b7280] mt-0.5">
                            {d.domain}
                          </p>
                          <p className="text-xs text-[#6b7280] mt-1 font-mono truncate">
                            {d.outputPort}
                          </p>
                        </div>
                        {selected && (
                          <Check className="w-5 h-5 text-primary flex-shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 2 — Dataspace */}
          {currentStep === 1 && (
            <div className="space-y-3">
              {(dataspaces ?? []).map((d) => {
                const selected = d.id === dataspaceId;
                return (
                  <button
                    key={d.id}
                    onClick={() => setDataspaceId(d.id)}
                    className={`w-full text-left p-4 rounded-[12px] border-2 transition-colors ${
                      selected
                        ? 'border-primary bg-primary-50/50'
                        : 'border-[#e5e7eb] hover:border-gray-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1">
                        <p className="text-sm font-medium text-[#111827]">
                          {d.name}
                        </p>
                        <p className="text-xs text-[#6b7280] mt-0.5">
                          {d.description}
                        </p>
                        <p className="text-xs text-[#9ca3af] mt-1">
                          {d.memberCount} member orgs
                        </p>
                      </div>
                      {selected && (
                        <Check className="w-5 h-5 text-primary flex-shrink-0" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 3 — Policy / rules */}
          {currentStep === 2 && (
            <div>
              <div className="space-y-3 mb-4">
                {(policies ?? []).map((p) => {
                  const selected = p.id === policyId;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setPolicyId(p.id)}
                      className={`w-full text-left p-4 rounded-[12px] border-2 transition-colors ${
                        selected
                          ? 'border-primary bg-primary-50/50'
                          : 'border-[#e5e7eb] hover:border-gray-400'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <p className="text-sm font-medium text-[#111827]">
                            {p.name}
                          </p>
                          <p className="text-xs text-[#6b7280] mt-0.5">
                            {p.summary}
                          </p>
                        </div>
                        {selected && (
                          <Check className="w-5 h-5 text-primary flex-shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedPolicy && (
                <div>
                  <p className="text-xs text-[#6b7280] mb-2">
                    This policy commits you to:
                  </p>
                  <PolicySummary policy={selectedPolicy} />
                </div>
              )}

              <div className="mt-4 pt-4 border-t border-[#e5e7eb]">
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
          )}

          {/* STEP 4 — Reach & review */}
          {currentStep === 3 && (
            <div>
              <label className="block text-sm font-medium text-[#374151] mb-2">
                Visibility
              </label>
              <div className="grid grid-cols-2 gap-3 mb-6">
                <button
                  onClick={() => setVisibility('LISTED')}
                  className={`p-4 rounded-[12px] border-2 text-left transition-colors ${
                    visibility === 'LISTED'
                      ? 'border-primary bg-primary-50/50'
                      : 'border-[#e5e7eb] hover:border-gray-400'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <Eye className="w-4 h-4 text-[#374151]" />
                    <p className="text-sm font-medium text-[#111827]">Listed</p>
                    {visibility === 'LISTED' && (
                      <Check className="w-4 h-4 text-primary ml-auto" />
                    )}
                  </div>
                  <p className="text-xs text-[#6b7280]">
                    Shown in the catalogue; any member of the dataspace can
                    discover it.
                  </p>
                </button>
                <button
                  onClick={() => setVisibility('UNLISTED')}
                  className={`p-4 rounded-[12px] border-2 text-left transition-colors ${
                    visibility === 'UNLISTED'
                      ? 'border-primary bg-primary-50/50'
                      : 'border-[#e5e7eb] hover:border-gray-400'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <EyeOff className="w-4 h-4 text-[#374151]" />
                    <p className="text-sm font-medium text-[#111827]">
                      Unlisted
                    </p>
                    {visibility === 'UNLISTED' && (
                      <Check className="w-4 h-4 text-primary ml-auto" />
                    )}
                  </div>
                  <p className="text-xs text-[#6b7280]">
                    Hidden from browse — accessible only via direct link.
                  </p>
                </button>
              </div>

              {/* Manual review toggle */}
              <div className="rounded-[12px] border border-[#e5e7eb] p-4 mb-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-[#111827]">
                      Review each access request myself
                    </p>
                    <p className="text-xs text-[#6b7280] mt-0.5">
                      When on, you approve or decline every incoming request
                      before access is granted. When off, requests are handled
                      automatically per the policy.
                    </p>
                  </div>
                  <button
                    onClick={() => setManualReview((v) => !v)}
                    className="flex-shrink-0 text-primary hover:text-primary-hover transition-colors"
                    aria-label={
                      manualReview
                        ? 'Turn off manual review'
                        : 'Turn on manual review'
                    }
                  >
                    {manualReview ? (
                      <ToggleRight className="w-9 h-9" />
                    ) : (
                      <ToggleLeft className="w-9 h-9 text-[#9ca3af]" />
                    )}
                  </button>
                </div>
              </div>

              {/* Summary preview */}
              {selectedDp && selectedDataspace && (
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <p className="text-xs font-medium text-[#6b7280] uppercase tracking-wider">
                      Preview
                    </p>
                    <span className="text-xs text-[#9ca3af]">
                      —{' '}
                      {visibility === 'LISTED'
                        ? 'what other orgs will see in the catalogue'
                        : 'what recipients with the link will see'}
                    </span>
                  </div>
                  <div className="bg-white rounded-[16px] border-2 border-dashed border-[#e5e7eb] p-5 max-w-md">
                    <div className="flex items-start gap-3 mb-3">
                      <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                        <Database className="w-5 h-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-[#6b7280] truncate">
                          Your organization
                        </p>
                        <h3 className="text-sm font-medium text-[#111827] leading-snug">
                          {selectedDp.name}
                        </h3>
                      </div>
                    </div>
                    <div className="mt-auto pt-3 border-t border-[#e5e7eb] space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-[#6b7280]">
                        <Globe className="w-3.5 h-3.5" />
                        <span className="truncate">
                          {selectedDataspace.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#6b7280]">
                        <Shield className="w-3.5 h-3.5" />
                        <span>{selectedPolicy?.name ?? '—'}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#6b7280]">
                        {visibility === 'LISTED' ? (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Listed — discoverable in the catalogue</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>
                              Unlisted — accessible by direct link only
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[#6b7280] mt-3 leading-5">
                    Nothing goes live until an approver in your organization
                    gives approval.
                  </p>
                </div>
              )}
            </div>
          )}
        </EntityModal>
      )}
    </div>
  );
}
