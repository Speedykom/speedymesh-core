import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import {
  Compass,
  Database,
  FileText,
  LayoutDashboard,
  Workflow,
  Users,
  Building2,
  UsersRound,
  Eye,
  KeyRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';
import EntityCard from '@/common/components/ui/EntityCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Pagination from '@/common/components/ui/Pagination';
import { Status } from '@/common/components/ui/Status';
import { NotFound } from '@/common/components/ui/NotFound';
import { usePermission } from '@/common/hooks/use-permission';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { useMeQuery } from '@/modules/auth/auth';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import {
  useDiscoverQuery,
  useDiscoverSummaryQuery,
} from '@/modules/discover/discover';
import type { DiscoverHit, DiscoverType } from '@/modules/discover/interface';
import { mayListType } from '@/modules/discover/utils/access';
import { groupProductsByDomain } from '@/modules/discover/utils/grouping';
import { searchHitActions } from '@/modules/search/utils/grouping';

// The backend reads one past its bound to know a list is cut; that extra row is never shown.
const CANDIDATE_BOUND = 500;
const lowerBound = (count: number): number =>
  Math.min(Math.max(0, count), CANDIDATE_BOUND);

const PAGE_SIZE = 20;

interface TypeDefinition {
  type: DiscoverType;
  icon: LucideIcon;
  accent: string;
}

// Adding another business-object type is one entry here once the backend
// exposes it. Rendering, selection, counts and list cards stay shared.
const TYPE_DEFINITIONS: readonly TypeDefinition[] = [
  {
    type: 'data_product',
    icon: Database,
    accent: 'bg-primary/10 text-primary',
  },
  {
    type: 'data_contract',
    icon: FileText,
    accent: 'bg-blue-50 text-blue-600',
  },
  {
    type: 'dashboard',
    icon: LayoutDashboard,
    accent: 'bg-purple-50 text-purple-600',
  },
  {
    type: 'pipeline',
    icon: Workflow,
    accent: 'bg-orange-50 text-orange-600',
  },
  { type: 'user', icon: Users, accent: 'bg-green-50 text-green-700' },
  {
    type: 'organization',
    icon: Building2,
    accent: 'bg-cyan-50 text-cyan-700',
  },
  { type: 'team', icon: UsersRound, accent: 'bg-rose-50 text-rose-700' },
];

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? '';

function DiscoverCard({
  hit,
  onRequestAccess,
}: {
  hit: DiscoverHit;
  onRequestAccess: (hit: DiscoverHit) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const status = hit.access_status;
  const actions = searchHitActions(hit);
  const mayRequest =
    hit.type === 'data_product' &&
    hit.access_type === 'public' &&
    hit.access === 'discoverable' &&
    !!hit.actions.request_access &&
    !!status &&
    !['owner', 'team', 'granted', 'pending', 'unknown'].includes(status);
  const mayOpen = !!actions.open;
  const metadata = [
    ...(hit.owner
      ? [{ label: t('discover.owner'), value: hit.owner.name }]
      : []),
    ...(hit.team ? [{ label: t('discover.team'), value: hit.team.name }] : []),
    ...(hit.domain
      ? [{ label: t('discover.domain'), value: hit.domain.name }]
      : []),
  ];
  const primaryAction = mayOpen
    ? {
        label: t('discover.view'),
        icon: <Eye className="h-4 w-4" />,
        onClick: () => router.push(actions.open as string),
      }
    : mayRequest
      ? {
          label: t('discover.requestAccess'),
          icon: <KeyRound className="h-4 w-4" />,
          onClick: () => onRequestAccess(hit),
        }
      : undefined;

  return (
    <EntityCard
      data-testid={`discover-card-${hit.type}-${hit.id}`}
      title={hit.title || hit.name}
      className="h-full [&_h3]:line-clamp-2 [&_h3]:whitespace-normal [&_h3]:break-words"
      status={
        status ? (
          <span data-testid="discover-access-status" data-status={status}>
            <Status
              status={status}
              label={t(`discover.access.${status}`)}
              display="dot"
            />
          </span>
        ) : undefined
      }
      metadata={metadata}
      primaryAction={primaryAction}
    >
      {hit.snippet ? (
        <p className="line-clamp-3 text-[13px] leading-5 text-gray-500">
          {hit.snippet}
        </p>
      ) : undefined}
    </EntityCard>
  );
}

export default function DiscoverPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { hasPermission } = usePermission();
  const { isLoading: userLoading } = useMeQuery('');
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const role = roleData?.user_data.role ?? '';
  const typeDefinitions = TYPE_DEFINITIONS.filter(({ type: listed }) =>
    mayListType(listed, hasPermission, role)
  );
  const requestedType = first(router.query.type);
  const type: DiscoverType =
    typeDefinitions.find(({ type: listed }) => listed === requestedType)
      ?.type ??
    typeDefinitions[0]?.type ??
    'user';
  const domain = type === 'data_product' ? first(router.query.domain) : '';
  const parsedPage = Number.parseInt(first(router.query.page), 10);
  const page = Number.isInteger(parsedPage) && parsedPage > 1 ? parsedPage : 1;
  const canDiscover = hasPermission('search:read');
  const ready = router.isReady && !userLoading && !roleLoading && canDiscover;
  const [requestHit, setRequestHit] = useState<DiscoverHit | null>(null);

  const {
    data: summary,
    isFetching: summaryLoading,
    isError: summaryError,
  } = useDiscoverSummaryQuery(undefined, { skip: !ready });
  const {
    currentData: listing,
    isFetching: listingLoading,
    isError: listingError,
    refetch,
  } = useDiscoverQuery(
    { type, domain: domain || undefined, page, pageSize: PAGE_SIZE },
    { skip: !ready }
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        (summary?.types ?? []).map((entry) => [entry.type, entry])
      ),
    [summary]
  );
  const groups = useMemo(
    () =>
      groupProductsByDomain(
        listing?.results ?? [],
        t('discover.unassignedDomain')
      ),
    [listing, t]
  );

  const hrefFor = (nextType: DiscoverType, nextDomain = '', nextPage = 1) => ({
    pathname: '/discover',
    query: {
      ...(nextType !== typeDefinitions[0]?.type ? { type: nextType } : {}),
      ...(nextDomain ? { domain: nextDomain } : {}),
      ...(nextPage > 1 ? { page: String(nextPage) } : {}),
    },
  });

  if (userLoading || roleLoading) {
    return (
      <Layout>
        <TopBar />
        <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-tremor-border bg-white">
          <PageLoader />
        </div>
      </Layout>
    );
  }

  if (!canDiscover) {
    return (
      <Layout>
        <TopBar />
        <NotFound />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />
      <div className="flex flex-col gap-7" data-testid="discover-page">
        <PageHeading
          title={t('discover.title')}
          subtitle={t('discover.subtitle')}
          className="mb-0"
        />

        <section
          aria-label={t('discover.objectTypes')}
          data-testid="discover-types"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7"
        >
          {typeDefinitions.map(({ type: tileType, icon: Icon, accent }) => {
            const selected = tileType === type;
            const summaryEntry = counts[tileType];
            const count = summaryEntry?.count ?? 0;
            const countLabel = summaryEntry?.truncated
              ? `${lowerBound(count)}+`
              : String(count);
            return (
              <Link
                key={tileType}
                href={hrefFor(tileType)}
                data-testid={`discover-tile-${tileType}`}
                aria-current={selected ? 'page' : undefined}
                className={`rounded-xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  selected
                    ? 'border-primary ring-1 ring-primary/20'
                    : 'border-hairline'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-lg ${accent}`}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  {summaryLoading && !summary ? (
                    <span className="h-6 w-10 animate-pulse rounded bg-gray-200" />
                  ) : (
                    <span className="text-2xl font-semibold leading-none text-gray-900">
                      {countLabel}
                    </span>
                  )}
                </div>
                <p className="mt-3 text-sm font-semibold text-gray-900">
                  {t(`discover.types.${tileType}`)}
                </p>
                <p className="mt-1 text-xs leading-5 text-gray-500">
                  {t(`discover.descriptions.${tileType}`)}
                </p>
              </Link>
            );
          })}
        </section>

        {type === 'data_product' && summary && summary.domains.length > 0 && (
          <nav
            aria-label={t('discover.domains')}
            className="flex flex-wrap gap-2"
          >
            <Link
              href={hrefFor('data_product')}
              aria-current={!domain ? 'page' : undefined}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                !domain
                  ? 'border-primary bg-primary text-white'
                  : 'border-hairline bg-white text-gray-600 hover:border-primary hover:text-primary'
              }`}
            >
              {t('discover.allDomains')}
            </Link>
            {summary.domains.map((entry) => (
              <Link
                key={entry.id}
                href={hrefFor('data_product', entry.id)}
                aria-current={domain === entry.id ? 'page' : undefined}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                  domain === entry.id
                    ? 'border-primary bg-primary text-white'
                    : 'border-hairline bg-white text-gray-600 hover:border-primary hover:text-primary'
                }`}
              >
                {entry.name} · {entry.count}
                {entry.truncated ? '+' : ''}
              </Link>
            ))}
          </nav>
        )}

        <section
          aria-labelledby="discover-results-title"
          className="space-y-5"
          data-testid="discover-results"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="discover-results-title"
                className="text-xl font-semibold text-gray-900"
              >
                {t(`discover.types.${type}`)}
              </h2>
              {listing && (
                <p className="mt-1 text-sm text-gray-500">
                  {listing.truncated
                    ? t('discover.countTruncated', {
                        count: lowerBound(listing.total),
                      })
                    : t('discover.count', { count: listing.total })}
                </p>
              )}
            </div>
            {listing?.incomplete ? (
              <p className="text-xs text-amber-700">
                {t('discover.incomplete')}
              </p>
            ) : (
              listing?.truncated && (
                <p className="text-xs text-gray-400">
                  {t('discover.truncated')}
                </p>
              )
            )}
          </div>

          {summaryError || listingError ? (
            <div className="rounded-xl border border-danger/20 bg-white px-6 py-12 text-center text-sm text-danger">
              {t('discover.error')}
            </div>
          ) : listingLoading && !listing ? (
            <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-tremor-border bg-white">
              <PageLoader />
            </div>
          ) : !listing || listing.results.length === 0 ? (
            <EmptyState
              icon={Compass}
              title={t('discover.noResults')}
              description={t('discover.noResultsDesc')}
            />
          ) : type === 'data_product' ? (
            <div className="space-y-8">
              {groups.map((group) => (
                <section
                  key={group.id || 'unassigned'}
                  aria-labelledby={`discover-domain-${group.id || 'unassigned'}`}
                  className="space-y-3"
                  data-testid="discover-domain-group"
                >
                  <div className="flex items-center gap-3">
                    <h3
                      id={`discover-domain-${group.id || 'unassigned'}`}
                      className="text-base font-semibold text-gray-800"
                    >
                      {group.name}
                    </h3>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                      {group.products.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {group.products.map((hit) => (
                      <DiscoverCard
                        key={hit.id}
                        hit={hit}
                        onRequestAccess={setRequestHit}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {listing.results.map((hit) => (
                <DiscoverCard
                  key={`${hit.type}-${hit.id}`}
                  hit={hit}
                  onRequestAccess={setRequestHit}
                />
              ))}
            </div>
          )}

          {listing && (
            <Pagination
              currentPage={listing.page}
              pageSize={listing.page_size}
              totalItems={listing.total}
              onPageChange={(nextPage) =>
                router.push(hrefFor(type, domain, nextPage))
              }
              isLoading={listingLoading}
            />
          )}
        </section>
      </div>

      {requestHit && (
        <RequestAccessModal
          product={{ id: requestHit.id, name: requestHit.name }}
          onClose={() => setRequestHit(null)}
          onSuccess={() => refetch()}
        />
      )}
    </Layout>
  );
}
