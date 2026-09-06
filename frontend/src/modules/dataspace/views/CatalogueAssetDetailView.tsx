import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  Building2,
  Globe,
  CheckCircle2,
  Send,
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  Shield,
  Check,
  Ban,
  ClipboardCheck,
  Database,
  CalendarDays,
  Download,
} from 'lucide-react';
import type {
  ProviderCredentialStatus,
  MyRequestStatus,
  PolicyClauseType,
  PolicyTemplate,
} from '../interface';
import { toast } from 'react-toastify';
import PageHeading from '@/common/components/ui/PageHeading';
import Button from '@/common/components/ui/Button';
import Modal from '@/common/components/ui/Modal';
import { BackButton } from '@/common/components/ui/BackButton';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { StatCard } from '@/common/components/ui/StatCard';
import { Status } from '@/common/components/ui/Status';
import Textarea from '@/common/components/ui/Textarea/Textarea';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { formatDateTime } from '@/common/utils/datetime';
import { useCatalogueAsset, usePolicies, useMyRequestForAsset } from '../hooks';

// Hardcoded here for now — not shared components.
const POLICY_CLAUSE_STYLE: Record<
  PolicyClauseType,
  { icon: typeof Check; cls: string; label: string }
> = {
  permission: { icon: Check, cls: 'text-primary', label: 'May' },
  prohibition: { icon: Ban, cls: 'text-red-600', label: 'Must not' },
  duty: { icon: ClipboardCheck, cls: 'text-amber-600', label: 'Must' },
};

function PolicyBlock({
  policy,
  compact = false,
}: {
  policy: PolicyTemplate;
  compact?: boolean;
}) {
  return (
    <div
      className={`bg-gray-50 rounded-[12px] border border-[#e5e7eb] ${compact ? 'p-3' : 'p-4'}`}
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
          <Shield className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-[#111827]">{policy.name}</p>
          <p className="text-xs text-[#6b7280] mt-0.5">{policy.summary}</p>
          {!compact && (
            <ul className="mt-3 space-y-1.5">
              {policy.clauses.map((c, i) => {
                const { icon: Icon, cls, label } = POLICY_CLAUSE_STYLE[c.type];
                return (
                  <li
                    key={i}
                    className="flex items-start gap-2 text-xs text-[#374151]"
                  >
                    <Icon
                      className={`w-3.5 h-3.5 mt-0.5 flex-shrink-0 ${cls}`}
                    />
                    <span>
                      <span className={`font-medium ${cls}`}>{label}</span>{' '}
                      {c.text}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// Maps to the shared Status component's vocabulary (status.tsx STATUS_MAP).
// AWAITING_DELIVERY is the one exception: it keeps its own brand-primary
// teal pill below, since Status has no teal variant and this is the one
// state we want to visually stand out as "ready for you", not generic green.
const MY_REQUEST_STATUS_KEY: Record<
  Exclude<MyRequestStatus, 'AWAITING_DELIVERY'>,
  { status: string; label: string; icon?: ReactNode }
> = {
  PENDING_PROVIDER_REVIEW: { status: 'pending', label: 'Provider reviewing' },
  AGREEMENT_SIGNED: { status: 'approved', label: 'Agreement signed' },
  // 'unknown' has no default icon in the shared Status component's map.
  DECLINED: {
    status: 'unknown',
    label: 'Declined',
    icon: <Ban className="h-3 w-3 flex-shrink-0" />,
  },
  ERROR: { status: 'error', label: 'Error' },
};

const CREDENTIAL_CONFIG: Record<
  ProviderCredentialStatus,
  {
    label: string;
    Icon: typeof ShieldCheck;
    iconCls: string;
    badgeCls: string;
    description: string;
  }
> = {
  verified: {
    label: 'Verified member',
    Icon: ShieldCheck,
    iconCls: 'text-emerald-600',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    description:
      'This organization holds a valid dataspace credential issued by the trust anchor.',
  },
  expired: {
    label: 'Credential expired',
    Icon: ShieldAlert,
    iconCls: 'text-amber-500',
    badgeCls: 'bg-amber-50 text-amber-700 border-amber-200',
    description:
      "The provider's dataspace credential has expired. New agreements may be blocked until it is renewed.",
  },
  unverified: {
    label: 'Not yet verified',
    Icon: ShieldOff,
    iconCls: 'text-gray-400',
    badgeCls: 'bg-gray-50 text-gray-600 border-gray-200',
    description:
      "This provider hasn't completed verification with the dataspace trust anchor. Proceed with caution.",
  },
};

function ProviderTrustCard({
  org,
  domain,
  credentialStatus,
}: {
  org: string;
  domain: string;
  credentialStatus?: ProviderCredentialStatus;
}) {
  const cfg = credentialStatus ? CREDENTIAL_CONFIG[credentialStatus] : null;
  const Icon = cfg?.Icon;
  return (
    <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
      <h3 className="text-base font-medium text-[#111827] mb-3">Provider</h3>
      <div className="flex items-start gap-3 mb-4">
        <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
          <Building2 className="w-5 h-5 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-[#111827]">{org}</p>
          <p className="text-xs text-[#6b7280] font-mono">{domain}</p>
        </div>
      </div>
      {cfg && Icon ? (
        <div className={`rounded-[8px] border px-3 py-2.5 ${cfg.badgeCls}`}>
          <div className="flex items-center gap-1.5 mb-1">
            <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${cfg.iconCls}`} />
            <span className="text-xs font-semibold">{cfg.label}</span>
          </div>
          <p className="text-xs leading-4 opacity-80">{cfg.description}</p>
        </div>
      ) : (
        <div className="rounded-[8px] border border-dashed border-[#e5e7eb] px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <ShieldOff className="w-3.5 h-3.5 text-[#9ca3af]" />
            <span className="text-xs text-[#9ca3af]">Trust status unknown</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CatalogueAssetDetailView() {
  const router = useRouter();
  const { id } = router.query;
  const assetId = typeof id === 'string' ? id : undefined;

  const { data: asset, isLoading } = useCatalogueAsset(assetId);
  const { data: policies } = usePolicies();
  const policy = policies?.find((p) => p.id === asset?.policyId);
  const { data: existingRequest } = useMyRequestForAsset(assetId);

  const [requestOpen, setRequestOpen] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [acknowledge, setAcknowledge] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useSetLastBreadcrumb(asset?.name);

  if (isLoading) {
    return <PageLoader />;
  }

  if (!asset) {
    return (
      <div className="text-center py-16 text-[#6b7280]">Asset not found.</div>
    );
  }

  const canSubmit = purpose.trim().length >= 10 && acknowledge;

  const submit = () => {
    setSubmitted(true);
    toast.success('Access request submitted. The provider will review it.');
  };

  const closeRequestModal = () => {
    setRequestOpen(false);
    setSubmitted(false);
    setPurpose('');
    setAcknowledge(false);
  };

  const hasActiveRequest =
    existingRequest && existingRequest.status !== 'DECLINED';
  const hasDeclinedRequest =
    existingRequest && existingRequest.status === 'DECLINED';

  return (
    <div className="flex flex-col gap-6 min-w-0 w-full">
      <div className="flex flex-col gap-4">
        <BackButton
          label="Back to catalogue"
          onClick={() => router.push('/dataspace/catalogue')}
        />

        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-3 min-w-0">
            <PageHeading title={asset.name} className="mb-0" />
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                Consuming
              </span>
              {asset.visibleToOrgs && (
                <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                  Restricted
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasActiveRequest ? (
              <Link
                href="/dataspace/my-requests"
                className="flex items-center gap-2 h-9 px-3 border border-emerald-200 bg-emerald-50 text-emerald-700 rounded-md text-sm font-medium shadow-sm hover:bg-emerald-100 transition-colors duration-200"
              >
                <CheckCircle2 className="h-4 w-4" />
                View my request
              </Link>
            ) : (
              <Button
                variant="primary"
                size="md"
                icon={Send}
                onClick={() => setRequestOpen(true)}
              >
                {hasDeclinedRequest ? 'Resubmit request' : 'Request access'}
              </Button>
            )}
          </div>
        </div>
      </div>

      {existingRequest && (
        <div
          className={`rounded-[12px] border p-4 ${
            hasDeclinedRequest
              ? 'bg-gray-50 border-gray-200'
              : 'bg-emerald-50 border-emerald-200'
          }`}
        >
          <p
            className={`text-sm font-medium ${hasDeclinedRequest ? 'text-gray-900' : 'text-emerald-900'}`}
          >
            {hasDeclinedRequest
              ? existingRequest.declinedAutomatically
                ? 'Your previous request was declined automatically by policy.'
                : 'Your previous request for this asset was declined.'
              : 'You already have a request for this asset.'}
          </p>
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            {existingRequest.status === 'AWAITING_DELIVERY' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200">
                <span className="inline-flex items-center justify-center rounded-full p-0.5 bg-primary/15">
                  <Download className="h-3 w-3 flex-shrink-0" />
                </span>
                Ready to consume
              </span>
            ) : (
              <Status
                status={MY_REQUEST_STATUS_KEY[existingRequest.status].status}
                label={MY_REQUEST_STATUS_KEY[existingRequest.status].label}
                icon={MY_REQUEST_STATUS_KEY[existingRequest.status].icon}
              />
            )}
            <Link
              href="/dataspace/my-requests"
              className={`text-xs underline ${hasDeclinedRequest ? 'text-gray-700 hover:text-gray-900' : 'text-emerald-800 hover:text-emerald-900'}`}
            >
              See details
            </Link>
          </div>
          {hasDeclinedRequest && existingRequest.declineReason && (
            <p className="text-xs text-gray-600 mt-2 leading-5">
              <span className="font-medium">
                {existingRequest.declinedAutomatically
                  ? 'Reason:'
                  : 'Provider reason:'}
              </span>{' '}
              {existingRequest.declineReason}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Only genuinely stat-like fields get the hero StatCard treatment —
              the rest are descriptive attributes, not metrics, and read better
              as a plain details list (see "About this asset" below). */}
          <div className="grid grid-cols-2 gap-4">
            <StatCard
              variant="hero"
              label="Volume"
              value={asset.recordCount || '—'}
              icon={Database}
              accent="bg-emerald-50 text-emerald-600"
            />
            <StatCard
              variant="hero"
              label="Last updated"
              value={formatDateTime(asset.lastUpdatedAt)}
              icon={CalendarDays}
              accent="bg-primary/10 text-primary"
            />
          </div>

          <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
            <h3 className="text-base font-medium text-[#111827] mb-3">
              About this asset
            </h3>
            <p className="text-sm text-[#374151] leading-6">
              {asset.description}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-[#ebe6e8] pt-4">
              <div className="flex items-center justify-between gap-3 min-w-0">
                <span className="text-xs text-[#6b7280] flex-shrink-0">
                  Domain
                </span>
                <span className="text-sm font-medium text-[#111827] text-right truncate">
                  {asset.domain}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 min-w-0">
                <span className="text-xs text-[#6b7280] flex-shrink-0">
                  Format
                </span>
                <span className="text-sm font-medium text-[#111827] text-right truncate">
                  {asset.format}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 min-w-0">
                <span className="text-xs text-[#6b7280] flex-shrink-0">
                  Update frequency
                </span>
                <span className="text-sm font-medium text-[#111827] text-right truncate">
                  {asset.updateFrequency}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 min-w-0">
                <span className="text-xs text-[#6b7280] flex-shrink-0">
                  Asset ID
                </span>
                <span className="text-sm font-medium text-[#111827] font-mono text-right truncate">
                  {asset.id}
                </span>
              </div>
            </div>

            {asset.tags.length > 0 && (
              <div className="mt-5">
                <p className="text-xs text-[#6b7280] mb-2">Tags</p>
                <div className="flex flex-wrap gap-1.5">
                  {asset.tags.map((t) => (
                    <span
                      key={t}
                      className="text-xs px-2 py-1 rounded-full bg-gray-100 text-[#374151]"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
            <h3 className="text-base font-medium text-[#111827] mb-3">
              Terms of use (policy)
            </h3>
            <p className="text-sm text-[#6b7280] mb-4 leading-6">
              By requesting access, you agree to abide by every clause of this
              policy. The provider may audit or revoke access at any time.
            </p>
            {policy && <PolicyBlock policy={policy} />}
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <ProviderTrustCard
            org={asset.providerOrg}
            domain={asset.providerDomain}
            credentialStatus={asset.providerCredentialStatus}
          />

          <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
            <h3 className="text-base font-medium text-[#111827] mb-3">
              Dataspace
            </h3>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-primary-50 flex items-center justify-center flex-shrink-0">
                <Globe className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium text-[#111827]">
                  {asset.dataspaceName}
                </p>
                <p className="text-xs text-[#6b7280] mt-0.5">
                  Federated dataspace
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Modal
        isOpen={requestOpen}
        onClose={closeRequestModal}
        title={submitted ? 'Request submitted' : 'Request access'}
        subtitle={submitted ? undefined : `to ${asset.name}`}
        footer={
          submitted ? undefined : (
            <>
              <Button variant="neutral" size="md" onClick={closeRequestModal}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={submit}
                disabled={!canSubmit}
              >
                Submit request
              </Button>
            </>
          )
        }
      >
        {!submitted ? (
          <div className="space-y-5">
            <Textarea
              label="Purpose"
              required
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              rows={4}
              placeholder="e.g. Correlating national vaccination coverage with cross-border measles trends…"
              hint="Describe how you plan to use this data. Providers often use this to decide."
            />

            {policy && (
              <div>
                <p className="text-sm font-medium text-[#374151] mb-2">
                  You'll be bound by this policy:
                </p>
                <PolicyBlock policy={policy} compact />
              </div>
            )}

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledge}
                onChange={(e) => setAcknowledge(e.target.checked)}
                className="mt-1 w-4 h-4 rounded cursor-pointer accent-primary flex-shrink-0"
              />
              <span className="text-sm text-[#374151] leading-5">
                I confirm that my organization will use this data strictly under
                the terms of the attached policy, and that our identity will be
                recorded in the provider's audit trail.
              </span>
            </label>
          </div>
        ) : (
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-5">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <p className="text-sm text-[#6b7280] leading-6 mb-6">
              Your request for{' '}
              <span className="font-medium text-[#374151]">{asset.name}</span>{' '}
              has been sent to{' '}
              <span className="font-medium text-[#374151]">
                {asset.providerOrg}
              </span>
              . You'll be notified when they respond.
            </p>
            <div className="flex items-center justify-center gap-3">
              <Button variant="neutral" size="md" onClick={closeRequestModal}>
                Close
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  closeRequestModal();
                  router.push('/dataspace/my-requests');
                }}
              >
                View my requests
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
