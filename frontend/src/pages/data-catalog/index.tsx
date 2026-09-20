import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Database } from 'lucide-react';
import GridListToggle from '@/common/components/ui/GridListToggle';
import CatalogCard from '@/modules/data-product/components/CatalogCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { Unauthorized } from '@/common/components/ui/Unauth';
import Pagination from '@/common/components/ui/Pagination';
import { usePermission } from '@/common/hooks/use-permission';
import Layout from '@/common/components/layout/Layout';
import TopBar from '@/common/components/layout/TopBar';
import {
  useListDataProductsCatalogQuery,
  useGetDataProductsPermissionsQuery,
  useListDomainsQuery,
  useGetTagsQuery,
} from '@/modules/data-product/data-product';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import { useMeQuery } from '@modules/auth/auth';
import {
  DataProduct,
  DataProductPermission,
  DataProductScope,
  Domain,
} from '@/modules/data-product/interface';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';

export default function DataCatalogPage() {
  const { t, i18n } = useTranslation();
  const { hasPermission: hasPagePermission } = usePermission();
  const { data: userData, isLoading: userLoading } = useMeQuery('');
  const isMemberOfTeamOrOrg = userData?.team_org_membership;

  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [tagsFilter, setTagsFilter] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [requestModalProduct, setRequestModalProduct] =
    useState<DataProduct | null>(null);

  const handleSearchChange = (value: string) => {
    setDebouncedSearch(value);
    setPage(1);
  };

  const {
    data: productsData,
    isLoading,
    isFetching,
  } = useListDataProductsCatalogQuery({
    page,
    search: debouncedSearch,
    domain: domainFilter,
    tags: tagsFilter.join(','),
  });
  const { data: permissionsData } = useGetDataProductsPermissionsQuery();
  const { data: myAccessRequests, refetch: refetchMyAccessRequests } =
    useGetMyAccessRequestsQuery();
  const { data: domains } = useListDomainsQuery();
  const { data: tagsData } = useGetTagsQuery();

  const domainMap = useMemo(
    () =>
      Object.fromEntries((domains ?? []).map((d: Domain) => [d.id, d.name])),
    [domains]
  );
  const tagMap = useMemo(
    () =>
      Object.fromEntries(
        ((tagsData as any)?.tags ?? []).map((t: any) => [t.id, t.name])
      ),
    [tagsData]
  );

  const products: DataProduct[] = useMemo(
    () => (productsData as any)?.resources ?? [],
    [productsData]
  );
  const totalCount: number = (productsData as any)?.total_count ?? 0;

  const activeFiltersCount = (domainFilter ? 1 : 0) + tagsFilter.length;

  const pendingIds = useMemo(
    () =>
      new Set(
        (myAccessRequests?.requests ?? [])
          .filter((r) => r.status === 'PENDING')
          .map((r) => r.resource.id)
      ),
    [myAccessRequests]
  );

  const hasPermission = useCallback(
    (productId: string, scope: DataProductScope) =>
      permissionsData
        ?.find((dp: DataProductPermission) => dp.id === productId)
        ?.scopes?.includes(scope),
    [permissionsData]
  );

  const getOwnerName = (p: DataProduct) =>
    p.team?.members?.find((m: any) => m.role === 'owner')?.name || 'Unknown';

  if (userLoading) {
    return (
      <Layout>
        <TopBar />

        <div className="flex flex-col gap-6">
          {/* ── Header ── */}
          <div>
            <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
              {t('dataCatalog.title')}
            </h1>
            <p className="text-[16px] text-[#6b7280] leading-6">
              {t('dataCatalog.description')}
            </p>
          </div>

          <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        </div>
      </Layout>
    );
  }

  if (!hasPagePermission('data-product:read') || !isMemberOfTeamOrOrg) {
    return (
      <Layout>
        <TopBar />
        {!isMemberOfTeamOrOrg && (
          <p className="text-center text-red-500 mt-4 max-w-md mx-auto">
            Some elements may not be visible due to limited access. You are not
            assigned to any organization or team!
          </p>
        )}
        <Unauthorized />
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar />

      <div className="flex flex-col gap-6">
        {/* ── Header ── */}
        <div>
          <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
            {t('dataCatalog.title')}
          </h1>
          <p className="text-[16px] text-[#6b7280] leading-6">
            {t('dataCatalog.description')}
          </p>
        </div>

        {/* ── Search & Filter ── */}
        <div className="flex items-center gap-3">
          <SearchInput
            value={debouncedSearch}
            onChange={handleSearchChange}
            placeholder={t('dataCatalog.searchPlaceholder')}
          />

          <FilterPanel
            label={t('dataCatalog.filtersTitle')}
            clearLabel={t('buttons.clear', { defaultValue: 'Clear' })}
            activeCount={activeFiltersCount}
            onClear={() => {
              setDomainFilter('');
              setTagsFilter([]);
              setPage(1);
            }}
            sections={[
              {
                type: 'radio-list',
                label: t('dataCatalog.domainLabel'),
                value: domainFilter,
                onChange: (v) => {
                  setDomainFilter(v);
                  setPage(1);
                },
                options: [
                  { value: '', label: t('dataCatalog.allDomains') },
                  ...(domains ?? []).map((d: Domain) => ({
                    value: d.id,
                    label: d.name,
                  })),
                ],
              },
              ...((tagsData as any)?.tags?.length
                ? [
                    {
                      type: 'chip-group-multi' as const,
                      label: t('dataCatalog.tagsLabel', {
                        defaultValue: 'Tags',
                      }),
                      value: tagsFilter,
                      onChange: (v: string[]) => {
                        setTagsFilter(v);
                        setPage(1);
                      },
                      options: ((tagsData as any)?.tags ?? []).map(
                        (tag: any) => ({
                          value: tag.id,
                          label: tag.name,
                        })
                      ),
                    },
                  ]
                : []),
            ]}
          />

          <GridListToggle value={viewMode} onChange={setViewMode} />
        </div>

        {/* ── Results count ── */}
        {!isLoading && !isFetching && totalCount > 0 && (
          <p className="text-[14px] text-[#6b7280]">
            {t('dataCatalog.showingAll', { count: totalCount })}
          </p>
        )}

        {/* ── Grid / Empty state ── */}
        {isLoading || isFetching ? (
          <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={Database}
            title={
              debouncedSearch
                ? t('dataCatalog.noSearchResults', { query: debouncedSearch })
                : t('dataCatalog.noResults')
            }
            description={
              debouncedSearch
                ? t('dataCatalog.tryDifferentSearch')
                : t('dataCatalog.noResultsDesc')
            }
          />
        ) : (
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
                : 'flex flex-col gap-3'
            }
          >
            {products.map((product) => {
              const canView = hasPermission(product.id, DataProductScope.view);
              const canConsume = hasPermission(
                product.id,
                DataProductScope.consume
              );
              const canOwn = hasPermission(product.id, DataProductScope.own);
              const hasFullAccess = canConsume || canOwn;
              // Public products are always previewable even without an explicit Keycloak view grant
              const canPreview = canView || product.access_type === 'public';
              const viewOnly = canPreview && !hasFullAccess;
              const isPending = pendingIds.has(product.id);
              const ownerName = getOwnerName(product);

              const purpose = product.description?.purpose;
              const formattedUpdate = product.last_update
                ? new Date(product.last_update).toLocaleDateString(
                    i18n.language === 'fr' ? 'fr-FR' : 'en-GB',
                    {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    }
                  )
                : null;

              return (
                <CatalogCard
                  key={product.id}
                  productId={product.id}
                  name={product.name}
                  purpose={purpose}
                  ownerName={ownerName}
                  teamName={product.team?.name}
                  domainName={
                    product.domain
                      ? (domainMap[product.domain] ?? product.domain)
                      : undefined
                  }
                  formattedUpdate={formattedUpdate}
                  version={product.version}
                  scheduleInterval={product.scheduleInterval}
                  tagNames={(product.tags ?? []).map(
                    (tag: string) => tagMap[tag] ?? tag
                  )}
                  accessType={product.access_type}
                  enablePreview={product.enable_preview}
                  hasFullAccess={hasFullAccess}
                  isPending={isPending}
                  viewOnly={viewOnly}
                  onRequestAccess={() => setRequestModalProduct(product)}
                  variant={viewMode}
                />
              );
            })}
          </div>
        )}

        {/* ── Pagination ── */}
        <Pagination
          currentPage={page}
          totalItems={totalCount}
          pageSize={6}
          onPageChange={setPage}
          className="mt-6"
        />
      </div>

      <RequestAccessModal
        product={requestModalProduct}
        onClose={() => setRequestModalProduct(null)}
        onSuccess={refetchMyAccessRequests}
      />
    </Layout>
  );
}
