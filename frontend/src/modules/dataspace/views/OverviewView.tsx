import { useTranslation } from 'react-i18next';
import { useMemo, useState, type ElementType } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck,
  Inbox,
  Package,
  Send,
  Share2,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import PageHeading from '@/common/components/ui/PageHeading';
import { StatCard } from '@/common/components/ui/StatCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { ActivityFeed } from '@/common/components/ui/ActivityFeed';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import Button from '@/common/components/ui/Button';
import CardButton from '@/common/components/ui/CardButton';
import { formatDate } from '@/common/utils/datetime';
import { useDataspaceRoles } from '../hooks';
import {
  useListActivityQuery,
  useListDataspacesQuery,
  useListOutgoingRequestsQuery,
  useListPublicationsQuery,
  useListReceivedRequestsQuery,
  useListTransfersQuery,
} from '../dataspace-api';
import {
  useApprovalHistoryQuery,
  useTeamReviewHistoryQuery,
} from '../dataspace-approvals';
import { dataspaceNameById, publicationFromApi } from '../publication-mappers';
import {
  countOutgoingRequests,
  countPublications,
  latestLive,
  overviewLinks,
  RECENT_TRANSFERS_PERIOD,
  type OverviewPublicationFilter,
} from '../overview';
import { matchesFilter as matchesOutgoingFilter } from '../outgoing-requests';
import {
  activityErrorKey,
  activityLabel,
  sinceForPeriod,
  toActivityFeedItems,
  type ApiActivityRow,
} from '../activity';
import { ACTIVITY_EVENT_META } from '../components/activityEventMeta';
import { DataspaceActivityDetail } from '../components/DataspaceActivityDetail';
import PublishModal from '../components/PublishModal';
import { NoDataspaceRole } from '../components/DataspacePageGate';

// How many of the latest events the page shows; Audit has the rest.
const LATEST_ACTIVITY = 6;

// The same first page the review screens open on, so the count here is the
// one on their Waiting tab (and comes from the same cache entry).
const TEAM_WAITING = { status: 'pending_team_review', page: 1 } as const;
const ORGANIZATION_WAITING = { status: 'pending_approval', page: 1 } as const;
// The Requests received list counts its pending requests with these too.
const RECEIVED_PENDING = { reviewStatus: 'pending', pageSize: 1 } as const;

// The publication statuses shown as small links under the cards: they matter
// when there are some, and are noise when there are none.
const SECONDARY_PUBLICATION_FILTERS: {
  filter: Exclude<OverviewPublicationFilter, 'live' | 'pending'>;
  labelKey: string;
  tone: ChipTone;
}[] = [
  {
    filter: 'changes_requested',
    labelKey: 'dataspace.overview.changesRequestedLabel',
    tone: 'warning',
  },
  {
    filter: 'draft',
    labelKey: 'dataspace.overview.draftsLabel',
    tone: 'neutral',
  },
  {
    filter: 'rejected',
    labelKey: 'dataspace.overview.rejectedLabel',
    tone: 'danger',
  },
  {
    filter: 'revoked',
    labelKey: 'dataspace.overview.revokedLabel',
    tone: 'danger',
  },
];

const CARD_GRID = 'grid gap-3 grid-cols-2 lg:grid-cols-4';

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

type ChipTone = 'neutral' | 'warning' | 'danger';

const CHIP_COUNT_TONE: Record<ChipTone, string> = {
  neutral: 'text-gray-900',
  warning: 'text-amber-700',
  danger: 'text-red-700',
};

// A smaller count than a card, linking to its list the same way.
function CountChip({
  count,
  label,
  href,
  tone,
}: {
  count: number | string;
  label: string;
  href: string;
  tone: ChipTone;
}) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3 py-1 text-xs text-gray-600 hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className={`font-semibold ${CHIP_COUNT_TONE[tone]}`}>{count}</span>{' '}
      {label}
    </Link>
  );
}

// Something waiting on the viewer, shown above the counts.
interface AttentionBanner {
  key: string;
  icon: ElementType;
  title: string;
  description: string;
  action: { label: string; href: string };
}

// A count from a query: a dash when it could not be loaded, rather than a
// zero that would read as "nothing there".
function countValue(
  count: number | undefined,
  isError: boolean
): number | string {
  if (isError) return '—';
  return count ?? 0;
}

export default function OverviewView() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  // DataspacePageGate has already waited for these and ruled out "no
  // dataspace role at all". Organization approvals, deciding received
  // requests and accepting agreements are the manager's; drafting and
  // publishing are the user's; the team queue is the team admin's.
  const { isUser, isManager, isTeamAdmin } = useDataspaceRoles();
  const member = isUser || isManager;
  const [publishOpen, setPublishOpen] = useState(false);
  const [openedEvent, setOpenedEvent] = useState<ApiActivityRow | null>(null);
  // Fixed when the page opens, so the queries keep one cache entry.
  const [recentSince] = useState(() => sinceForPeriod(RECENT_TRANSFERS_PERIOD));

  const publicationsQuery = useListPublicationsQuery(undefined, {
    skip: !member,
  });
  const { data: dataspaces } = useListDataspacesQuery(undefined, {
    skip: !member,
  });
  const outgoingQuery = useListOutgoingRequestsQuery(undefined, {
    skip: !member,
  });
  const teamWaiting = useTeamReviewHistoryQuery(TEAM_WAITING, {
    skip: !member || !isTeamAdmin,
  });
  const organizationWaiting = useApprovalHistoryQuery(ORGANIZATION_WAITING, {
    skip: !member || !isManager,
  });
  const receivedPending = useListReceivedRequestsQuery(RECEIVED_PENDING, {
    skip: !member,
  });
  const completedTransfers = useListTransfersQuery(
    { state: 'COMPLETED', since: recentSince, pageSize: 1 },
    { skip: !member }
  );
  const failedTransfers = useListTransfersQuery(
    { state: 'FAILED', since: recentSince, pageSize: 1 },
    { skip: !member }
  );
  const activity = useListActivityQuery(
    { page: 1, pageSize: LATEST_ACTIVITY },
    { skip: !member }
  );

  const publications = useMemo(
    () => (publicationsQuery.data ?? []).map(publicationFromApi),
    [publicationsQuery.data]
  );
  const myRequests = useMemo(
    () => outgoingQuery.data ?? [],
    [outgoingQuery.data]
  );
  const recentlyLive = useMemo(() => latestLive(publications), [publications]);
  const openRequests = useMemo(
    () =>
      myRequests
        .filter((r) => matchesOutgoingFilter(r.status, 'in_progress'))
        .slice(0, 3),
    [myRequests]
  );

  // A team admin holding neither dataspace role: Team approvals (in the
  // sidebar) is theirs, but nothing on this page is. That's a permissions
  // message, not a call to action.
  if (!member) {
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

  // Whether to show the welcome hub is decided by what the organization
  // shares and asks for, so the page waits for those two.
  const isLoading = publicationsQuery.isLoading || outgoingQuery.isLoading;
  const loadFailed = publicationsQuery.isError && outgoingQuery.isError;
  const isNew =
    !publicationsQuery.isError &&
    !outgoingQuery.isError &&
    publications.length === 0 &&
    myRequests.length === 0;

  // Drafting is the dataspace_user's; a manager only sees the list.
  const requestDataHref = isUser
    ? '/dataspace/my-requests?new=1'
    : '/dataspace/my-requests';

  const teamWaitingCount = teamWaiting.data?.count ?? 0;
  const organizationWaitingCount = organizationWaiting.data?.count ?? 0;
  const receivedPendingCount = receivedPending.data?.count ?? 0;
  const agreementsToAccept = countOutgoingRequests(
    myRequests,
    'agreement_pending'
  );
  const changesRequested = countPublications(publications, 'changes_requested');

  const banners = (
    [
      isTeamAdmin &&
        teamWaitingCount > 0 && {
          key: 'team',
          icon: Users,
          title: t('dataspace.overview.teamReviewsMessage', {
            count: teamWaitingCount,
          }),
          description: t('dataspace.overview.teamReviewsHint'),
          action: {
            label: t('dataspace.overview.reviewAction'),
            href: overviewLinks.teamReviews,
          },
        },
      isManager &&
        organizationWaitingCount > 0 && {
          key: 'organization',
          icon: ShieldCheck,
          title: t('dataspace.overview.pendingApprovalManagerMessage', {
            count: organizationWaitingCount,
          }),
          description: t('dataspace.overview.pendingApprovalManagerHint'),
          action: {
            label: t('dataspace.overview.reviewAction'),
            href: overviewLinks.organizationReviews,
          },
        },
      isManager &&
        receivedPendingCount > 0 && {
          key: 'received',
          icon: Inbox,
          title: t('dataspace.overview.receivedPendingMessage', {
            count: receivedPendingCount,
          }),
          description: t('dataspace.overview.receivedPendingHint'),
          action: {
            label: t('dataspace.overview.reviewAction'),
            href: overviewLinks.pendingReceivedRequests,
          },
        },
      isManager &&
        agreementsToAccept > 0 && {
          key: 'agreements',
          icon: FileCheck,
          title: t('dataspace.overview.agreementsToAcceptMessage', {
            count: agreementsToAccept,
          }),
          description: t('dataspace.overview.agreementsToAcceptHint'),
          action: {
            label: t('dataspace.overview.openAction'),
            href: overviewLinks.myRequests('agreement_pending'),
          },
        },
      isUser &&
        changesRequested > 0 && {
          key: 'changes',
          icon: AlertCircle,
          title: t('dataspace.overview.changesRequestedMessage', {
            count: changesRequested,
          }),
          description: t('dataspace.overview.changesRequestedHint'),
          action: {
            label: t('dataspace.overview.openAction'),
            href: overviewLinks.publications('changes_requested'),
          },
        },
    ] as (AttentionBanner | false)[]
  ).filter((banner): banner is AttentionBanner => banner !== false);

  // Shown only when there are some (or the count could not be loaded).
  const failedCount = failedTransfers.data?.count ?? 0;
  const secondaryCounts = [
    ...SECONDARY_PUBLICATION_FILTERS.map(({ filter, labelKey, tone }) => ({
      count: publicationsQuery.isError
        ? '—'
        : countPublications(publications, filter),
      label: t(labelKey),
      href: overviewLinks.publications(filter),
      tone,
    })),
    {
      count: failedTransfers.isError ? '—' : failedCount,
      label: t('dataspace.overview.transfersFailedLabel'),
      href: overviewLinks.recentTransfers('FAILED'),
      tone: 'danger' as ChipTone,
    },
  ].filter((chip) => chip.count !== 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title={t('dataspace.overview.pageTitle')}
        subtitle={t('dataspace.overview.pageSubtitle')}
        className="mb-0"
        action={
          !isLoading && !isNew && isUser ? (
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
        }
      />

      {isLoading ? (
        <PageLoader />
      ) : loadFailed ? (
        <div className="bg-white rounded-[16px] border border-border">
          <ErrorState
            title={t('dataspace.overview.loadFailed')}
            onRetry={() => {
              void publicationsQuery.refetch();
              void outgoingQuery.refetch();
            }}
            retryLabel={t('dataspace.overview.retry')}
          />
        </div>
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
          {/* What is waiting on this viewer, by their roles */}
          {banners.length > 0 && (
            <div className="space-y-2">
              {banners.map(({ key, ...banner }) => (
                <NotificationBanner key={key} {...banner} />
              ))}
            </div>
          )}

          {/* SHARING half */}
          <section aria-labelledby="overview-sharing" className="space-y-3">
            <div className="flex items-center gap-2">
              <ModeTag mode="share" />
              <h2
                id="overview-sharing"
                className="text-sm font-medium text-[#111827]"
              >
                {t('dataspace.overview.sharingSectionTitle')}
              </h2>
            </div>
            {/* Deciding a received request and accepting an agreement are the
                manager's (ADR §2): anyone else reads those counts as waiting on a
                manager, not as their own task. */}
            <div className={CARD_GRID}>
              <StatCard
                variant="hero"
                label={t('dataspace.overview.liveSharesLabel')}
                value={countValue(
                  countPublications(publications, 'live'),
                  publicationsQuery.isError
                )}
                icon={Package}
                accent="bg-emerald-50 text-emerald-700"
                href={overviewLinks.publications('live')}
              />
              <StatCard
                variant="hero"
                label={t('dataspace.overview.inReviewLabel')}
                value={countValue(
                  countPublications(publications, 'pending'),
                  publicationsQuery.isError
                )}
                icon={Clock}
                accent="bg-amber-50 text-amber-600"
                href={overviewLinks.publications('pending')}
              />
              <StatCard
                variant="hero"
                label={t(
                  isManager
                    ? 'dataspace.overview.receivedPendingLabel'
                    : 'dataspace.overview.receivedPendingOthersLabel'
                )}
                value={countValue(
                  receivedPending.data?.count,
                  receivedPending.isError
                )}
                loading={receivedPending.isLoading}
                icon={Inbox}
                accent="bg-primary/10 text-primary"
                href={overviewLinks.pendingReceivedRequests}
              />
              <StatCard
                variant="hero"
                label={t('dataspace.overview.transfersCompletedLabel')}
                value={countValue(
                  completedTransfers.data?.count,
                  completedTransfers.isError
                )}
                loading={completedTransfers.isLoading}
                icon={CheckCircle2}
                accent="bg-emerald-50 text-emerald-700"
                href={overviewLinks.recentTransfers('COMPLETED')}
              />
            </div>
            {secondaryCounts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {secondaryCounts.map((chip) => (
                  <CountChip key={chip.href} {...chip} />
                ))}
              </div>
            )}
          </section>

          {/* CONSUMING half */}
          <section aria-labelledby="overview-consuming" className="space-y-3">
            <div className="flex items-center gap-2">
              <ModeTag mode="consume" />
              <h2
                id="overview-consuming"
                className="text-sm font-medium text-[#111827]"
              >
                {t('dataspace.overview.consumingSectionTitle')}
              </h2>
            </div>
            <div className={CARD_GRID}>
              <StatCard
                variant="hero"
                label={t(
                  isManager
                    ? 'dataspace.overview.agreementsToAcceptLabel'
                    : 'dataspace.overview.agreementsToAcceptOthersLabel'
                )}
                value={countValue(agreementsToAccept, outgoingQuery.isError)}
                icon={FileCheck}
                accent="bg-primary/10 text-primary"
                href={overviewLinks.myRequests('agreement_pending')}
              />
              <StatCard
                variant="hero"
                label={t('dataspace.overview.myOpenRequestsLabel')}
                value={countValue(
                  countOutgoingRequests(myRequests, 'in_progress'),
                  outgoingQuery.isError
                )}
                icon={Send}
                accent="bg-amber-50 text-amber-600"
                href={overviewLinks.myRequests('in_progress')}
              />
            </div>
          </section>

          {/* Activity + side panels */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <div className="bg-white border border-[#ebe6e8] rounded-lg p-6">
                <h3 className="text-base font-medium text-[#111827] mb-4">
                  {t('dataspace.overview.latestActivityTitle')}
                </h3>
                {activity.isError ? (
                  <ErrorState
                    title={t('dataspace.audit.errors.title')}
                    description={t(activityErrorKey(activity.error))}
                    onRetry={() => activity.refetch()}
                    retryLabel={t('dataspace.audit.retry')}
                  />
                ) : (
                  <ActivityFeed
                    activities={toActivityFeedItems(
                      activity.data?.items ?? [],
                      t
                    )}
                    isLoading={activity.isLoading}
                    noActivityLabel={t('dataspace.overview.noActivityYetLabel')}
                    viewAllLabel={t('dataspace.overview.seeAllLabel')}
                    viewAllHref={overviewLinks.activity}
                    eventLabel={(type) => activityLabel(type, t)}
                    eventMeta={ACTIVITY_EVENT_META}
                    onSelect={(item) =>
                      setOpenedEvent(
                        activity.data?.items.find(
                          (row) => row.id === item.id
                        ) ?? null
                      )
                    }
                  />
                )}
              </div>
            </div>
            <div className="space-y-4">
              {/* Recently live */}
              <div className="bg-white border border-[#ebe6e8] rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-medium text-[#111827]">
                    {t('dataspace.overview.recentlyLiveTitle')}
                  </h3>
                  <Link
                    href={overviewLinks.publications('live')}
                    className="text-xs text-primary-700 hover:text-primary-800"
                  >
                    {t('dataspace.overview.allLink')}
                  </Link>
                </div>
                {recentlyLive.length === 0 ? (
                  <EmptyState
                    variant="flat"
                    icon={Package}
                    title={t('dataspace.overview.noSharesYetTitle')}
                    description={t('dataspace.overview.noSharesYetDescription')}
                  />
                ) : (
                  <div className="space-y-2">
                    {recentlyLive.map((p) => (
                      <Link
                        key={p.id}
                        href={overviewLinks.publication(p.id)}
                        className="block p-2 -mx-2 rounded-lg hover:bg-gray-50 transition-colors"
                      >
                        <p className="text-sm font-medium text-[#111827] truncate">
                          {p.dataProductName}
                        </p>
                        <p className="text-xs text-[#6b7280] mt-0.5 truncate">
                          {t('dataspace.overview.liveSinceWithDataspace', {
                            date: formatDate(
                              p.approvedAt ?? p.createdAt,
                              i18n.language
                            ),
                            dataspaceName: dataspaceNameById(
                              dataspaces,
                              p.dataspaceId
                            ),
                          })}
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
                    href={overviewLinks.myRequests('in_progress')}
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
                        href={overviewLinks.myRequest(r.id)}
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

      <DataspaceActivityDetail
        row={openedEvent}
        onClose={() => setOpenedEvent(null)}
      />
      <PublishModal
        isOpen={publishOpen}
        onClose={() => setPublishOpen(false)}
      />
    </div>
  );
}
