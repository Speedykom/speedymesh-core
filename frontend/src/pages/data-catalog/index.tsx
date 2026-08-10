import { useState, useMemo, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, ChevronLeft, ChevronRight, Database } from 'lucide-react';
import GridListToggle from '@/common/components/ui/GridListToggle';
import CatalogCard from '@/modules/data-product/components/CatalogCard';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { Unauthorized } from '@/common/components/ui/Unauth';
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

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [tagsFilter, setTagsFilter] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [requestModalProduct, setRequestModalProduct] =
    useState<DataProduct | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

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
  const totalPages: number = (productsData as any)?.total_pages ?? 1;
  const totalCount: number = (productsData as any)?.total_count ?? 0;

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (page > 3) pages.push('...');
      for (
        let i = Math.max(2, page - 1);
        i <= Math.min(totalPages - 1, page + 1);
        i++
      )
        pages.push(i);
      if (page < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  };

  const btnBase =
    'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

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

  if (userLoading) return <PageLoader />;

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
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-[16px] h-[16px] text-[#9ca3af]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t('dataCatalog.searchPlaceholder')}
              className="w-full h-[40px] pl-9 pr-4 rounded-[10px] border border-[#e5e7eb] text-[14px] text-[#111827] placeholder-[#9ca3af] bg-white outline-none focus:border-[#56a09a] focus:ring-1 focus:ring-[#56a09a] transition-colors"
            />
          </div>

          <FilterPanel
            label={t('dataCatalog.filtersTitle')}
            clearLabel={t('common.clear', { defaultValue: 'Clear' })}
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
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
                : 'flex flex-col gap-3'
            }
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-white border border-[#e5e7eb] rounded-[12px] p-5 flex flex-col gap-4 animate-pulse"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="h-4 bg-[#f3f4f6] rounded w-3/4 mb-2" />
                    <div className="h-3 bg-[#f3f4f6] rounded w-full" />
                  </div>
                </div>
                <div className="border-t border-[#f3f4f6] pt-4 flex flex-col gap-3">
                  {[0, 1, 2].map((j) => (
                    <div key={j} className="flex items-center justify-between">
                      <div className="h-3 bg-[#f3f4f6] rounded w-1/4" />
                      <div className="h-3 bg-[#f3f4f6] rounded w-1/3" />
                    </div>
                  ))}
                </div>
                <div className="border-t border-[#f3f4f6] pt-4 mt-auto">
                  <div className="h-[42px] bg-[#f3f4f6] rounded-[8px]" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={Database}
            title={
              search
                ? t('dataCatalog.noSearchResults', { query: search })
                : t('dataCatalog.noResults')
            }
            description={
              search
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
        {totalCount > 6 && (
          <div className="flex items-center justify-between mt-6">
            <p className="text-[13px] text-[#6b7280]">
              {t('pagination.showing')}{' '}
              <span className="font-medium text-[#1f2937]">
                {(page - 1) * 6 + 1}–{Math.min(page * 6, totalCount)}
              </span>{' '}
              {t('pagination.of')}{' '}
              <span className="font-medium text-[#1f2937]">{totalCount}</span>{' '}
              {t('pagination.results')}
            </p>
            <div className="flex items-center gap-1">
              <button
                className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              {getPageNumbers().map((p, i) =>
                p === '...' ? (
                  <span
                    key={`e-${i}`}
                    className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    onClick={() => setPage(p as number)}
                    className={`${btnBase} ${
                      p === page
                        ? 'bg-[#56a09a] text-white border border-[#56a09a]'
                        : 'bg-white border border-[#e5e7eb] text-[#1f2937] hover:border-[#56a09a] hover:text-[#56a09a]'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}
              <button
                className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <RequestAccessModal
        product={requestModalProduct}
        onClose={() => setRequestModalProduct(null)}
        onSuccess={refetchMyAccessRequests}
      />
    </Layout>
  );
}
