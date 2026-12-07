import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { UserRoundX, Eye, KeyRound } from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import EntityCard from '@/common/components/ui/EntityCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import PageHeading from '@/common/components/ui/PageHeading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Pagination from '@/common/components/ui/Pagination';
import { Status } from '@/common/components/ui/Status';
import Tabs from '@/common/components/ui/Tabs';
import { NotFound } from '@/common/components/ui/NotFound';
import { usePermission } from '@/common/hooks/use-permission';
import {
  useSetBreadcrumbMiddle,
  useSetLastBreadcrumb,
} from '@/common/hooks/use-breadcrumbs';
import { useMeQuery } from '@/modules/auth/auth';
import { useAppsQuery } from '@/modules/app-access/app-access';
import AppAccessTab from '@/modules/app-access/components/AppAccessTab';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import type { ProfileHit, ProfileObjectType, ProfileType } from '../interface';
import { useProfileQuery } from '../profile';
import { HIT_TYPE_ICONS } from '@/modules/search/components/hitTypes';
import { searchHitActions } from '@/modules/search/utils/grouping';
import {
  profileBreadcrumbLabel,
  profileBreadcrumbMiddle,
} from '../utils/breadcrumb';

const OBJECT_TYPES: ProfileObjectType[] = [
  'data_product',
  'data_contract',
  'dashboard',
  'pipeline',
];
const CANDIDATE_BOUND = 500;
const PAGE_SIZE = 10;

const isNotFound = (error: unknown) =>
  Boolean(
    error &&
      typeof error === 'object' &&
      'status' in error &&
      error.status === 404
  );

function ObjectCard({
  hit,
  onRequestAccess,
}: {
  hit: ProfileHit;
  onRequestAccess: (hit: ProfileHit) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const actions = searchHitActions(hit);
  const status = hit.access_status ?? hit.access;
  const metadata = [
    ...(hit.owner
      ? [{ label: t('discover.owner'), value: hit.owner.name }]
      : []),
    ...(hit.team ? [{ label: t('discover.team'), value: hit.team.name }] : []),
    ...(hit.domain
      ? [{ label: t('discover.domain'), value: hit.domain.name }]
      : []),
  ];
  const primaryAction = actions.open
    ? {
        label: t('profile.view'),
        icon: <Eye className="h-4 w-4" />,
        onClick: () => router.push(actions.open as string),
      }
    : actions.requestAccess
      ? {
          label: t('profile.requestAccess'),
          icon: <KeyRound className="h-4 w-4" />,
          onClick: () => onRequestAccess(hit),
        }
      : undefined;

  return (
    <EntityCard
      data-testid={`profile-object-${hit.type}-${hit.id}`}
      title={hit.title || hit.name}
      metadata={metadata}
      status={
        <span data-testid="profile-access-status" data-status={status}>
          <Status
            status={status}
            label={t(`discover.access.${status}`)}
            display="dot"
          />
        </span>
      }
      primaryAction={primaryAction}
      className="h-full"
    >
      {hit.snippet ? (
        <p className="line-clamp-3 text-[13px] leading-5 text-gray-500">
          {hit.snippet}
        </p>
      ) : undefined}
    </EntityCard>
  );
}

function ProfileSection({
  profileType,
  identifier,
  objectType,
}: {
  profileType: ProfileType;
  identifier: string;
  objectType: ProfileObjectType;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [requestHit, setRequestHit] = useState<ProfileHit | null>(null);
  const { data, isLoading, isFetching, isError, refetch } = useProfileQuery({
    type: profileType,
    id: identifier,
    page,
    pageSize: PAGE_SIZE,
  });
  const listing = data?.objects[objectType];
  const Icon = HIT_TYPE_ICONS[objectType];
  const count = listing?.truncated
    ? Math.min(listing.total, CANDIDATE_BOUND)
    : (listing?.total ?? 0);

  return (
    <>
      <section
        data-testid={`profile-section-${objectType}`}
        aria-labelledby={`profile-section-title-${objectType}`}
        className="space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h2
                id={`profile-section-title-${objectType}`}
                className="text-xl font-semibold text-gray-900"
              >
                {t(`discover.types.${objectType}`)}
              </h2>
              {listing && (
                <p className="text-sm text-gray-500">
                  {listing.truncated
                    ? t('profile.countTruncated', { count })
                    : t('profile.count', { count })}
                </p>
              )}
            </div>
          </div>
          {listing && (listing.incomplete || listing.truncated) && (
            <p className="text-xs text-amber-700">
              {listing.incomplete
                ? t('profile.incomplete')
                : t('profile.truncated')}
            </p>
          )}
        </div>

        {isLoading && !listing ? (
          <div className="flex min-h-32 items-center justify-center">
            <PageLoader />
          </div>
        ) : isError || !listing ? (
          <div className="rounded-xl border border-dashed border-hairline bg-white px-6 py-8 text-center text-sm text-danger">
            {t('profile.error')}
          </div>
        ) : listing.results.length ? (
          <div
            className={`grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3 ${
              isFetching ? 'opacity-60' : ''
            }`}
          >
            {listing.results.map((hit) => (
              <ObjectCard
                key={`${hit.type}-${hit.id}`}
                hit={hit}
                onRequestAccess={setRequestHit}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-hairline bg-white px-6 py-8 text-center text-sm text-gray-500">
            {t('profile.empty')}
          </div>
        )}

        {listing && (
          <Pagination
            currentPage={data.page}
            pageSize={data.page_size}
            totalItems={listing.total}
            onPageChange={setPage}
            isLoading={isFetching}
          />
        )}
      </section>

      {requestHit && (
        <RequestAccessModal
          product={{ id: requestHit.id, name: requestHit.name }}
          onClose={() => setRequestHit(null)}
          onSuccess={() => refetch()}
        />
      )}
    </>
  );
}

export default function ProfilePage({
  type,
  identifier,
}: {
  type: ProfileType;
  identifier: string;
}) {
  const { t } = useTranslation();
  const { hasPermission } = usePermission();
  const { isLoading: userLoading } = useMeQuery('');
  const canRead = hasPermission('search:read');
  const [tab, setTab] = useState<'overview' | 'appAccess'>('overview');
  // The App access tab belongs to an organisation the person is in and an app
  // this deployment relays to; the backend answers an empty list otherwise.
  const apps = useAppsQuery(identifier, {
    skip: type !== 'organization' || userLoading || !canRead || !identifier,
  });
  const appList = apps.data ?? [];
  const { data, isLoading, isError, error } = useProfileQuery(
    { type, id: identifier, page: 1, pageSize: PAGE_SIZE },
    { skip: userLoading || !canRead || !identifier }
  );
  useSetLastBreadcrumb(profileBreadcrumbLabel(data?.profile));
  useSetBreadcrumbMiddle(
    profileBreadcrumbMiddle(type, t('managementSidebarMenu.orgBtn'))
  );

  if (userLoading || isLoading || (!identifier && !isError)) {
    return (
      <Layout>
        <TopBar />
        <div className="flex min-h-[240px] items-center justify-center rounded-2xl border border-tremor-border bg-white">
          <PageLoader />
        </div>
      </Layout>
    );
  }

  if (!canRead) {
    return (
      <Layout>
        <TopBar />
        <NotFound />
      </Layout>
    );
  }

  if (isError || !data) {
    const missing = isNotFound(error);
    return (
      <Layout>
        <TopBar />
        <EmptyState
          icon={UserRoundX}
          title={missing ? t('profile.notFoundTitle') : t('profile.error')}
          description={missing ? t('profile.notFoundDescription') : undefined}
        />
      </Layout>
    );
  }

  const header = data.profile;
  return (
    <Layout>
      <TopBar />
      <div className="flex flex-col gap-8" data-testid="profile-page">
        <div data-testid="profile-header">
          <PageHeading
            title={header.name}
            subtitle={t('profile.subtitle', {
              kind: t(`profile.kind.${header.type}`).toLocaleLowerCase(),
            })}
            className="mb-0"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-gray-500">
            {header.parent_organization && (
              <span>
                {t('profile.parentOrganization')}:{' '}
                <Link
                  className="font-medium text-primary hover:underline"
                  href={`/organizations/${header.parent_organization.id}/profile`}
                >
                  {header.parent_organization.name}
                </Link>
              </span>
            )}
            {header.member_count != null && (
              <span data-testid="profile-member-count">
                {t('profile.memberCount', { count: header.member_count })}
              </span>
            )}
          </div>
        </div>

        {data.incomplete && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {t('profile.incomplete')}
          </p>
        )}

        {appList.length > 0 && (
          <Tabs
            idBase="profile"
            className="-mb-4"
            activeKey={tab}
            onChange={setTab}
            tabs={[
              { key: 'overview', label: t('appAccess.tabOverview') },
              { key: 'appAccess', label: t('appAccess.tab') },
            ]}
          />
        )}

        {tab === 'appAccess' && appList.length > 0 ? (
          <AppAccessTab apps={appList} organizationId={identifier} />
        ) : (
          OBJECT_TYPES.map((objectType) => (
            <ProfileSection
              key={objectType}
              profileType={type}
              identifier={identifier}
              objectType={objectType}
            />
          ))
        )}
      </div>
    </Layout>
  );
}
