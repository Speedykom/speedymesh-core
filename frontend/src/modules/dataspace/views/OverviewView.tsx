import { useTranslation } from 'react-i18next';
import { useState, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import {
  Package,
  Clock,
  Ban,
  Inbox,
  AlertCircle,
  FileCheck,
  Send,
  Upload,
  ArrowRight,
  Users,
  Eye,
  Download,
  Shield,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  FileSignature,
  Share2,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { StatCard } from '@/common/components/ui/StatCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import Button from '@/common/components/ui/Button';
import type { AuditEvent, AuditEventType } from '../interface';
import {
  useMetrics,
  useAudit,
  usePublications,
  useDataspaceRoles,
} from '../hooks';
import { useListOutgoingRequestsQuery } from '../dataspace-api';
import { isOpenRequest } from '../outgoing-requests';
import PublishModal from '../components/PublishModal';
import { NoDataspaceRole } from '../components/DataspacePageGate';
import CardButton from '@/common/components/ui/CardButton';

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

export default function OverviewView() {
  const { t } = useTranslation();
  const router = useRouter();
  // DataspacePageGate has already waited for these and ruled out "no
  // dataspace role at all". Approvals, Requests received and revoke are the
  // manager's; drafting and publishing are the user's.
  const { isUser, isManager } = useDataspaceRoles();
  const { data: metrics, isLoading: mLoading } = useMetrics();
  const { data: audit, isLoading: auditLoading } = useAudit();
  const { data: publications, isLoading: pLoading } = usePublications();
  // The requests the tenant sent are real (SPEED-1470); the rest of this page
  // still reads the mocks.
  const { data: myRequests } = useListOutgoingRequestsQuery();
  const [publishOpen, setPublishOpen] = useState(false);

  const isLoading = mLoading || pLoading;
  const hasSharing = (publications?.length ?? 0) > 0;
  const hasConsuming = (myRequests?.length ?? 0) > 0;
  const isNew = !hasSharing && !hasConsuming;
  const pendingCount = metrics?.pendingApproval ?? 0;
  const declinedRequests = (myRequests ?? []).filter(
    (r) => r.status === 'declined'
  ).length;
  const agreementsToAccept = (myRequests ?? []).filter(
    (r) => r.status === 'agreement_pending'
  ).length;
  const openRequestCount = (myRequests ?? []).filter((r) =>
    isOpenRequest(r.status)
  ).length;
  // Drafting is the dataspace_user's; a manager only sees the list.
  const requestDataHref = isUser
    ? '/dataspace/my-requests?new=1'
    : '/dataspace/my-requests';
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
    () => (myRequests ?? []).filter((r) => isOpenRequest(r.status)).slice(0, 3),
    [myRequests]
  );

  // A team admin holding neither dataspace role: Team approvals (in the
  // sidebar) is theirs, but nothing on this page is. That's a permissions
  // message, not a call to action.
  if (!isUser && !isManager) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeading
          title={t('dataspace.overview.pageTitle')}
          className="mb-0"
        />
        <NoDataspaceRole />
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
            isUser ? (
              <div className="flex gap-2">
                <Button
                  variant="neutral"
                  size="md"
                  icon={Send}
                  onClick={() => router.push(requestDataHref)}
                >
                  {t('dataspace.overview.requestDataButton')}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  icon={Share2}
                  onClick={() => setPublishOpen(true)}
                >
                  {t('dataspace.overview.shareAProductButton')}
                </Button>
              </div>
            ) : undefined
          ) : undefined
        }
      />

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
            {isUser && (
              <CardButton
                onClick={() => setPublishOpen(true)}
                className="p-6 group"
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
              </CardButton>
            )}

            <CardButton
              onClick={() => router.push(requestDataHref)}
              className="p-6 group"
            >
              <div className="flex items-center gap-3 mb-4">
                <Send className="w-4 h-4 text-[#374151]" strokeWidth={1.75} />
                <ModeTag mode="consume" />
              </div>
              <h3 className="text-base font-medium text-[#111827] mb-2">
                {t('dataspace.overview.requestDataTitle')}
              </h3>
              <p className="text-sm text-[#6b7280] leading-6 mb-4">
                {t('dataspace.overview.requestDataDescription')}
              </p>
              <span className="text-sm font-medium text-[#374151] inline-flex items-center gap-1">
                {isUser
                  ? t('dataspace.overview.newRequestLink')
                  : t('dataspace.overview.seeRequestsLink')}
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </CardButton>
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
                  {isManager && (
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
                    href="/dataspace/my-requests?status=ended"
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
                  isManager ? '/dataspace/approvals' : '/dataspace/publications'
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
              <Link href="/dataspace/my-requests?status=agreement_pending">
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.agreementsToAcceptLabel')}
                  value={agreementsToAccept}
                  icon={FileCheck}
                  accent="bg-primary/10 text-primary"
                />
              </Link>
              <Link href="/dataspace/my-requests?status=in_progress">
                <StatCard
                  variant="hero"
                  label={t('dataspace.overview.myOpenRequestsLabel')}
                  value={openRequestCount}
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
                        href={`/dataspace/my-requests/${r.id}`}
                        className="block p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors"
                      >
                        <p className="text-sm font-medium font-mono text-[#111827] truncate">
                          {r.asset_id}
                        </p>
                        <p className="text-xs text-[#6b7280] mt-0.5 truncate">
                          {t('dataspace.overview.fromPublisher', {
                            publisher: r.publisher_did,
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
