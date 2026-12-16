import { useState, useMemo, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { selectTourFilterOpenRequest } from '@/common/redux/TourSlice';
import { useTourWindow } from '@/common/components/tour/useTourWindow';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { Database } from 'lucide-react';
import GridListToggle from '@/common/components/ui/GridListToggle';
import CatalogCard from '@/modules/data-product/components/CatalogCard';
import Button from '@/common/components/ui/Button';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { SearchInput } from '@/common/components/ui/SearchInput';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { NotFound } from '@/common/components/ui/NotFound';
import { MembershipRequired } from '@/common/components/ui/MembershipRequired';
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
  Tag,
} from '@/modules/data-product/interface';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import { useSearchQuery } from '@/modules/search/search';
import {
  readSearchUrl,
  writeSearchUrl,
  type SearchUrlState,
} from '@/modules/search/utils/url';
import { tagIdsForNames } from '@/modules/search/utils/catalog';
import { MIN_QUERY_LENGTH } from '@/modules/search/components/SearchPalette';
import CatalogSearchResults from '@/modules/data-product/components/CatalogSearchResults';

/** The listing endpoint pages by six; a search page size is chosen. */
const LISTING_PAGE_SIZE = 6;
const SEARCH_PAGE_SIZES = [6, 12, 24, 48];

export default function DataCatalogPage() {
  const { t } = useTranslation();
  // The guided tour opens the filters on its filter step.
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  // The tour can open the request window itself, on the first product listed,
  // and ends a walkthrough of it when the request is sent or closed.
  const tourWindow = useTourWindow('request-access');
  const { formatDate } = useDateFormat();
  const { hasPermission: hasPagePermission } = usePermission();
  const { data: userData, isLoading: userLoading } = useMeQuery('');
  const isMemberOfTeamOrOrg = userData?.team_org_membership;
  const router = useRouter();

  // Query, filters and page live in the URL, as on /search. A query of two
  // characters or more goes to the search endpoint, which refuses shorter
  // ones; without one the page keeps the catalogue's own listing.
  const state = useMemo(() => readSearchUrl(router.query), [router.query]);
  const searching = router.isReady && state.q.length >= MIN_QUERY_LENGTH;
  // "Fully compliant only" (SPEED-1866) is the listing's own filter, so it
  // sits next to the search state in the URL rather than inside it.
  const compliant = router.query.compliant === '1';
  const [searchPageSize, setSearchPageSize] = useState(SEARCH_PAGE_SIZES[0]);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [requestModalProduct, setRequestModalProduct] = useState<Pick<
    DataProduct,
    'id' | 'name'
  > | null>(null);

  const urlOf = (search: SearchUrlState, onlyCompliant: boolean) => ({
    ...writeSearchUrl(search),
    ...(onlyCompliant ? { compliant: '1' } : {}),
  });

  const update = (next: Partial<SearchUrlState> & { compliant?: boolean }) => {
    const { compliant: nextCompliant = compliant, ...rest } = next;
    const query = urlOf({ ...state, ...rest }, nextCompliant);
    if (JSON.stringify(query) === JSON.stringify(urlOf(state, compliant)))
      return;
    router.replace({ pathname: '/data-catalog', query }, undefined, {
      shallow: true,
    });
  };

  const handleSearchChange = (value: string) => {
    // The input reports its value once on mount too; only a changed query
    // goes back to page one. The listing has no owner filter, so leaving
    // the search drops it; the search has no compliance filter, so
    // starting one drops "Fully compliant only".
    if (value === state.q) return;
    const willSearch = value.trim().length >= MIN_QUERY_LENGTH;
    update({
      q: value,
      page: 1,
      ...(willSearch ? { compliant: false } : { owner: '' }),
    });
  };

  const { data: domains } = useListDomainsQuery();
  const { data: tagsData } = useGetTagsQuery();
  const tagList: Tag[] = useMemo(() => tagsData?.tags ?? [], [tagsData]);

  const {
    data: productsData,
    isLoading,
    isFetching,
  } = useListDataProductsCatalogQuery(
    {
      page: state.page,
      domain: state.domain,
      tags: tagIdsForNames(state.tags, tagList).join(','),
      compliant,
    },
    {
      skip:
        !router.isReady || searching || (state.tags.length > 0 && !tagsData),
    }
  );
  // Cards come from currentData, the answer to these very filters; the
  // facets stay on data, disabled until currentData has caught up.
  const {
    data: searchData,
    currentData: searchCurrent,
    isFetching: searchFetching,
    isError: searchError,
  } = useSearchQuery(
    {
      q: state.q,
      types: ['data_product'],
      domain: state.domain,
      tags: state.tags,
      owner: state.owner,
      page: state.page,
      pageSize: searchPageSize,
    },
    { skip: !searching }
  );
  const { data: permissionsData } = useGetDataProductsPermissionsQuery();
  const { data: myAccessRequests, refetch: refetchMyAccessRequests } =
    useGetMyAccessRequestsQuery();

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

  const activeFiltersCount =
    (compliant ? 1 : 0) + (state.domain ? 1 : 0) + state.tags.length;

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
        {!isMemberOfTeamOrOrg ? <MembershipRequired /> : <NotFound />}
      </Layout>
    );
  }

  // The look-only tour shows the request window on a product the person
  // would really ask for: not their own, not one they can already use, not one
  // with a request pending. Any product if none fits: nothing can be sent.
  const previewProduct = (list: typeof products) =>
    list.find(
      (product) =>
        !hasPermission(product.id, DataProductScope.consume) &&
        !hasPermission(product.id, DataProductScope.own) &&
        !pendingIds.has(product.id)
    ) ??
    list[0] ??
    null;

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
            value={state.q}
            onChange={handleSearchChange}
            placeholder={t('dataCatalog.searchPlaceholder')}
            isLoading={searching && searchFetching}
            data-testid="catalog-search"
          />

          {!searching && (
            <FilterPanel
              testId="catalog-filter"
              forceOpen={tourWantsFilterOpen}
              label={t('dataCatalog.filtersTitle')}
              clearLabel={t('buttons.clear', { defaultValue: 'Clear' })}
              activeCount={activeFiltersCount}
              onClear={() =>
                update({ compliant: false, domain: '', tags: [], page: 1 })
              }
              sections={[
                {
                  type: 'radio-list',
                  label: t('dataCatalog.qualityLabel'),
                  value: compliant ? 'compliant' : '',
                  onChange: (v) =>
                    update({ compliant: v === 'compliant', page: 1 }),
                  options: [
                    { value: '', label: t('dataCatalog.allQualities') },
                    {
                      value: 'compliant',
                      label: t('dataCatalog.fullyCompliantOnly'),
                    },
                  ],
                },
                {
                  type: 'radio-list',
                  label: t('dataCatalog.domainLabel'),
                  value: state.domain,
                  onChange: (v) => update({ domain: v, page: 1 }),
                  options: [
                    { value: '', label: t('dataCatalog.allDomains') },
                    ...(domains ?? []).map((d: Domain) => ({
                      value: d.id,
                      label: d.name,
                    })),
                  ],
                },
                ...(tagList.length
                  ? [
                      {
                        type: 'chip-group-multi' as const,
                        label: t('dataCatalog.tagsLabel', {
                          defaultValue: 'Tags',
                        }),
                        // Tags are named in the URL, as the search takes
                        // them; the listing gets their ids.
                        value: state.tags,
                        onChange: (v: string[]) => update({ tags: v, page: 1 }),
                        options: tagList.map((tag) => ({
                          value: tag.name,
                          label: tag.name,
                        })),
                      },
                    ]
                  : []),
              ]}
            />
          )}

          <GridListToggle value={viewMode} onChange={setViewMode} />
        </div>

        {state.q && !searching && (
          <p className="text-[14px] text-gray-500">
            {t('search.minChars', { count: MIN_QUERY_LENGTH })}
          </p>
        )}

        {searching && (
          <CatalogSearchResults
            state={state}
            data={searchData}
            currentData={searchCurrent}
            isFetching={searchFetching}
            isError={searchError}
            viewMode={viewMode}
            pageSize={searchPageSize}
            pageSizeOptions={SEARCH_PAGE_SIZES}
            onPageSizeChange={setSearchPageSize}
            onChange={update}
            pendingIds={pendingIds}
            onRequestAccess={setRequestModalProduct}
          />
        )}

        {/* ── Results count ── */}
        {!searching && !isLoading && !isFetching && totalCount > 0 && (
          <p className="text-[14px] text-[#6b7280]">
            {t('dataCatalog.showingAll', { count: totalCount })}
          </p>
        )}

        {/* ── Grid / Empty state ── */}
        <div
          data-testid="catalog-results"
          className={searching ? 'hidden' : ''}
        >
          {searching ? null : isLoading || isFetching ? (
            <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
              <PageLoader />
            </div>
          ) : products.length === 0 && compliant ? (
            <EmptyState
              icon={Database}
              title={t('dataCatalog.noCompliantResults')}
              description={t('dataCatalog.noCompliantResultsDesc')}
            >
              <Button
                variant="outline"
                size="sm"
                onClick={() => update({ compliant: false, page: 1 })}
                data-testid="catalog-show-all-products"
              >
                {t('dataCatalog.showAllProducts')}
              </Button>
            </EmptyState>
          ) : products.length === 0 ? (
            <EmptyState
              icon={Database}
              title={t('dataCatalog.noResults')}
              description={t('dataCatalog.noResultsDesc')}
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
                const canView = hasPermission(
                  product.id,
                  DataProductScope.view
                );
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
                  ? formatDate(product.last_update)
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
                    conformity={product.conformity}
                    latestValidation={product.latest_validation ?? null}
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
        </div>

        {/* ── Pagination ── */}
        {!searching && (
          <Pagination
            currentPage={state.page}
            totalItems={totalCount}
            pageSize={LISTING_PAGE_SIZE}
            onPageChange={(page) => update({ page })}
            className="mt-6"
          />
        )}
      </div>

      <RequestAccessModal
        product={
          requestModalProduct ??
          (tourWindow.shown ? previewProduct(products) : null)
        }
        onClose={() => {
          // The tour opened it on the first product and closes it when it
          // moves on.
          if (tourWindow.shown) return;
          setRequestModalProduct(null);
          tourWindow.end();
        }}
        onSuccess={() => {
          refetchMyAccessRequests();
          tourWindow.end();
        }}
      />
    </Layout>
  );
}
