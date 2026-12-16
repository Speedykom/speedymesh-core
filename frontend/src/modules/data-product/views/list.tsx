import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import Link from 'next/link';
import {
  useGetDataProductsPermissionsQuery,
  useBatchDagStatusMutation,
  useListDataProductsQuery,
  useGetDataProductQuery,
} from '../data-product';
import ProductCard from '../components/ProductCard';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import AddDataProduct from './add';
import AddLightweightProduct from './add-lightweight';
import AddMergedProduct from './add-merged';
import { Delete as DeleteDataProduct } from './delete';
import EditProductFromList from '../components/EditProductFromList';
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { useSelector } from 'react-redux';
import { selectTourFilterOpenRequest } from '@/common/redux/TourSlice';
import { useTourWindow } from '@/common/components/tour/useTourWindow';
import { useQueryParamState } from '@/common/hooks/use-query-param-state';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import {
  useBadgeCounts,
  useMarkSeenWhileOpen,
} from '@/common/hooks/use-badge-counts';
import { Zap, Database } from 'lucide-react';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import PageHeading from '@/common/components/ui/PageHeading';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useErrorFlash } from '@/common/hooks/use-error-flash';
import { SearchInput } from '@/common/components/ui/SearchInput';
import Tabs from '@/common/components/ui/Tabs';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useGetTagsQuery } from '../data-product';
import { useSearch } from '@/common/contexts/SearchContext';
import {
  DataProduct,
  DataProductPermission,
  DataProductScope,
} from '../interface';
import { getPublicEnv } from '@/common/config/public-env';
import secureLocalStorage from 'react-secure-storage';
import Pagination from '@/common/components/ui/Pagination';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Button from '@/common/components/ui/Button';
import ListSearchResults from '@/modules/search/components/ListSearchResults';
import { MIN_QUERY_LENGTH } from '@/modules/search/components/SearchPalette';
import { normalizeListQuery } from '@/modules/search/utils/listSearch';
import {
  cameToCreateAProductToShare,
  MY_SHARES_HREF,
  SHARE_AGAIN_HREF,
} from '@/modules/dataspace/share-return';

function GrantedProductCard({
  resourceId,
  variant = 'grid',
}: {
  resourceId: string;
  variant?: 'grid' | 'list';
}) {
  const { t } = useTranslation();
  const { data: product, isLoading } = useGetDataProductQuery(resourceId, {
    skip: !resourceId,
  });

  if (isLoading) {
    return (
      <div className="rounded-[8px] bg-white border border-hairline animate-pulse">
        <div className="px-[25px] pt-[25px] pb-[25px] flex flex-col gap-4">
          <div className="h-4 bg-skeleton rounded w-24" />
          <div className="h-6 bg-skeleton rounded w-3/4" />
          <div className="h-4 bg-skeleton rounded w-1/2" />
          <div className="h-4 bg-skeleton rounded w-2/3" />
        </div>
      </div>
    );
  }

  if (!product) return null;

  const ownerName =
    product.team?.members?.find((m: any) => m.role === 'owner')?.name ||
    'Unknown';

  return (
    <ProductCard
      title={product.name}
      owner={ownerName}
      noConsumer={product.consumers || '0'}
      update={product.last_update || t('shared.unknown')}
      team={product.team?.name || t('shared.unknown')}
      tags={[]}
      accessType={product.access_type}
      conformity={product.conformity}
      productId={product.id}
      disabled={false}
      variant={variant}
    />
  );
}

export default function DataProductList() {
  const router = useRouter();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const { searchQuery, setSearchQuery } = useSearch();

  const productCreatedRef = useRef(false);
  // Sent by the dataspace publish wizard, which had no product to offer:
  // once a product is created, go back there to share it.
  const returnToSharing = cameToCreateAProductToShare(router.query.from);

  const { data: pipelineList }: { data?: PaginatedResponse<PipelineData> } =
    useGetAllPipelinesQuery({ page: 1, pageSize: '-1' });

  const [filter, setFilter] = useState('all');
  const [activeTab, setActiveTab] = useQueryParamState(
    'tab',
    ['2', '3', '4', 'granted'] as const,
    '2'
  );
  const badgeCounts = useBadgeCounts().data_products;
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [productToEditId, setProductToEditId] = useState<string | null>(null);
  const [isLightweightSidebarOpen, setLightweightSidebarOpen] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<any[]>([]);
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);
  const [availableProducts, setAvailableProducts] = useState<string[]>([]);
  const [successAction, setSuccessAction] = useState<'delete' | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();
  const { t } = useTranslation();
  const [productToDelete, setProductToDelete] = useState<DataProduct | null>(
    null
  );

  const handleDeleteError = (message: string) => {
    setDeleteError(message);
    triggerFlash();
  };

  // Show the success popup after a product is deleted from the detail page.
  useEffect(() => {
    if (router.query.deleted) {
      setSuccessAction('delete');
      const rest = { ...router.query };
      delete rest.deleted;
      router.replace({ pathname: router.pathname, query: rest }, undefined, {
        shallow: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.query.deleted]);
  // The guided tour opens the filters on its filter step.
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  // The tour can open the create window itself, and ends a walkthrough of it
  // when it is saved or closed.
  const tourWindow = useTourWindow('create-data-product');
  const currentUser = useSelector(selectCurrentUser);
  const isOrgAdmin =
    currentUser?.realm_access?.roles?.includes('organization_admin') ?? false;

  const { data: tagsData } = useGetTagsQuery();
  const tags: { id: string; name: string }[] = useMemo(
    () => (tagsData && Array.isArray(tagsData.tags) ? tagsData.tags : []),
    [tagsData]
  );
  const tagNameMap = useMemo(
    () => Object.fromEntries(tags.map((t) => [t.id, t.name])),
    [tags]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // A query goes to the global search, kept to the products the caller or
  // the caller's teams hold; without one the page keeps its tabs.
  const query = normalizeListQuery(searchQuery);
  const searching = query.length >= MIN_QUERY_LENGTH;
  const {
    data: DataProduct,
    isError,
    refetch: refetchList,
  } = useListDataProductsQuery(
    {
      page: currentPage,
      filter,
      tab: activeTab,
      tags: selectedTags.join(','),
      search: query,
    },
    { skip: searching }
  );

  const { data: myAccessRequests, refetch: refetchMyAccessRequests } =
    useGetMyAccessRequestsQuery();
  // While searching, the list is skipped and the team tab is not on screen.
  useMarkSeenWhileOpen(
    'products_team',
    activeTab === '3' && !searching,
    badgeCounts.team,
    refetchList
  );
  useMarkSeenWhileOpen(
    'products_granted',
    activeTab === 'granted',
    badgeCounts.granted,
    refetchMyAccessRequests
  );
  const grantedProducts = useMemo(
    () =>
      (myAccessRequests?.requests ?? []).filter(
        (r) =>
          r.status === 'APPROVED' &&
          (!query ||
            r.resource.name.toLowerCase().includes(query.toLowerCase()))
      ),
    [myAccessRequests, query]
  );

  const PAGE_SIZE = 6;
  const grantedTotalCount = grantedProducts.length;
  const grantedPageItems = grantedProducts.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const { data: myTabCount } = useListDataProductsQuery(
    {
      page: 1,
      filter,
      tab: '2',
      tags: selectedTags.join(','),
      search: query,
    },
    { skip: searching }
  );
  const { data: teamTabCount } = useListDataProductsQuery(
    {
      page: 1,
      filter,
      tab: '3',
      tags: selectedTags.join(','),
      search: query,
    },
    { skip: searching }
  );
  const { data: orgTabCount } = useListDataProductsQuery(
    {
      page: 1,
      filter,
      tab: '4',
      tags: selectedTags.join(','),
      search: query,
    },
    { skip: searching }
  );

  const {
    data: permissionsData,
    isLoading: permissionsLoading,
    isError: permissionsError,
  } = useGetDataProductsPermissionsQuery();

  const hasPermission = useCallback(
    (product: any, scope: DataProductScope) => {
      return permissionsData
        ?.find((dp: DataProductPermission) => dp.id === product.id)
        ?.scopes?.includes(scope);
    },
    [permissionsData]
  );

  useEffect(() => {
    if (!isMergeMode || !DataProduct?.resources?.length || !permissionsData)
      return;

    const tokens = secureLocalStorage.getItem('tokens') as {
      accessToken?: string;
    };
    if (!tokens?.accessToken) return;

    const pageProducts = DataProduct.resources.filter((p: any) =>
      hasPermission(p, DataProductScope.consume)
    );
    const toCheck = pageProducts
      .filter((p: any) => !availableProducts.includes(p.id))
      .map((p: any) => ({ id: p.id, name: p.name }));

    if (!toCheck.length) return;

    (async () => {
      try {
        const results = await Promise.all(
          toCheck.map(async (p: { id: string; name: string }) => {
            try {
              const resp = await fetch(
                `${getPublicEnv('NEXT_PUBLIC_BASE_URL')}/api/dataproduct/${encodeURIComponent(p.id)}/has-data/`,
                { headers: { Authorization: `Bearer ${tokens.accessToken}` } }
              );
              if (!resp.ok) return null;
              const data = await resp.json();
              return data?.has_data ? p.id : null;
            } catch {
              return null;
            }
          })
        );
        const newlyAvailable = results.filter((id): id is string =>
          Boolean(id)
        );
        if (newlyAvailable.length) {
          setAvailableProducts((prev) =>
            Array.from(new Set([...prev, ...newlyAvailable]))
          );
        }
      } catch {
        // silent
      }
    })();
  }, [
    isMergeMode,
    DataProduct,
    permissionsData,
    availableProducts,
    hasPermission,
  ]);

  const handleCreationSuccess = () => {
    productCreatedRef.current = true;
    setSidebarOpen(false);
  };

  const sortedProducts = [...(DataProduct?.resources || [])].sort(
    (a, b) =>
      new Date(b.creation_date).getTime() - new Date(a.creation_date).getTime()
  );

  const canShowMergeButton = useMemo(
    () =>
      (permissionsData ?? []).filter((dp: DataProductPermission) =>
        dp.scopes?.includes(DataProductScope.consume)
      ).length >= 2,
    [permissionsData]
  );

  const filteredProducts = sortedProducts
    .filter((p) => (p.name ?? '').toLowerCase().includes(query.toLowerCase()))
    .filter((p) => {
      if (filter === 'all') return true;
      return p.access_type === filter;
    });

  const getOwnerName = (product: DataProduct) =>
    product.team?.members?.find((m) => m.role === 'owner')?.name || 'Unknown';

  const tabFilteredProducts = filteredProducts;
  const currentItems = tabFilteredProducts;
  const serverTotalCount =
    (DataProduct as any)?.total_count ?? tabFilteredProducts.length;

  const [fetchBatchDagStatus, { data: batchStatusData }] =
    useBatchDagStatusMutation();
  const [dagStatuses, setDagStatuses] = useState<Record<string, string>>({});

  const visibleNames = useMemo(
    () => currentItems.map((p: any) => p.name).filter(Boolean),
    [currentItems]
  );

  const lastRequestedKeyRef = useRef<string>('');
  const namesKey = useMemo(
    () => (visibleNames.length ? [...visibleNames].sort().join(',') : ''),
    [visibleNames]
  );

  useEffect(() => {
    if (!namesKey) return;
    if (lastRequestedKeyRef.current === namesKey) return;
    lastRequestedKeyRef.current = namesKey;
    fetchBatchDagStatus({ names: visibleNames });
  }, [namesKey, fetchBatchDagStatus, visibleNames]);

  useEffect(() => {
    if (batchStatusData?.statuses) {
      setDagStatuses((prev) => ({ ...prev, ...batchStatusData.statuses }));
    }
  }, [batchStatusData]);

  if (isError || permissionsError)
    return (
      <p className="p-8 text-red-500">
        {t('dataProduct.list.errorLoadingData')}
      </p>
    );

  const activeFiltersCount = (filter !== 'all' ? 1 : 0) + selectedTags.length;

  const reloadIfProductCreated = () => {
    if (!productCreatedRef.current) return;
    productCreatedRef.current = false;
    if (returnToSharing) {
      router.push(SHARE_AGAIN_HREF);
      return;
    }
    router.reload();
  };

  const openSidebar = () => setSidebarOpen(true);
  const closeSidebar = () => {
    setSidebarOpen(false);
    reloadIfProductCreated();
  };
  const openLightweightSidebar = () => setLightweightSidebarOpen(true);
  const closeLightweightSidebar = () => {
    setLightweightSidebarOpen(false);
    reloadIfProductCreated();
  };

  const openDeleteModal = (product: DataProduct) => setProductToDelete(product);

  const toggleMergeMode = () => {
    const next = !isMergeMode;
    setIsMergeMode(next);
    setSelectedProducts([]);
    if (!next) setAvailableProducts([]);
  };

  const toggleProductSelection = (product: any) => {
    if (!isMergeMode) return;
    setSelectedProducts((prev) => {
      const already = prev.some((i) => i.id === product.id);
      return already
        ? prev.filter((i) => i.id !== product.id)
        : [...prev, product];
    });
  };

  const resetMerge = () => {
    setIsMergeMode(false);
    setSelectedProducts([]);
    setAvailableProducts([]);
  };

  const thirdTabValue = isOrgAdmin ? '4' : '3';
  const thirdTabLabel = isOrgAdmin
    ? t('dataProduct.list.createdByOrganisation')
    : t('dataProduct.list.createdByTeam');
  const thirdTabCount = isOrgAdmin
    ? ((orgTabCount as any)?.total_count ?? 0)
    : ((teamTabCount as any)?.total_count ?? 0);

  const showMergeButton = canShowMergeButton && !isMergeMode && !searching;

  return (
    <div className="min-h-full">
      <PageHeading
        title={t('topbar.dataProducts')}
        subtitle={t('dataProduct.list.description')}
        className="mb-6"
      />

      {returnToSharing && (
        <div className="mb-5">
          <InlineAlert
            variant="info"
            data-testid="create-to-share-notice"
            message={
              <>
                {t('dataProduct.list.createToShareNotice')}{' '}
                <Link
                  href={MY_SHARES_HREF}
                  className="font-medium text-primary-700 hover:text-primary-800"
                >
                  {t('dataProduct.list.backToMyShares')}
                </Link>
              </>
            }
          />
        </div>
      )}

      {deleteError && (
        <div className="mb-5">
          <InlineAlert
            key={flashKey}
            variant="error"
            message={deleteError}
            onDismiss={() => setDeleteError(null)}
            className={flashClassName}
          />
        </div>
      )}

      {/* Search + action buttons */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 mb-5">
        {/* Search */}
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={t('dataProduct.list.searchPlaceholder', {
            defaultValue: 'Search for data products by name',
          })}
        />

        {/* Toolbar controls: every control gets its own full-width row on
            mobile, same treatment throughout — Add New, Lightweight, Merge,
            Filters, and the grid/list toggle. Everything returns to a
            single natural-width row from sm: up. */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 w-full sm:w-auto">
          {/* Add New */}
          <Button
            variant="primary"
            size="lg"
            icon={Database}
            onClick={openSidebar}
            data-testid="dp-open-add"
            className="w-full sm:w-auto"
          >
            {t('dataProduct.list.addNewDataProduct')}
          </Button>

          {/* Lightweight */}
          <Button
            variant="neutral"
            size="lg"
            icon={Zap}
            onClick={openLightweightSidebar}
            data-testid="lightweight-open-button"
            className="w-full sm:w-auto"
          >
            {t('dataProduct.list.lightweightButton')}
          </Button>

          {/* Merge */}
          {showMergeButton && (
            <Button
              variant="neutral"
              size="lg"
              onClick={toggleMergeMode}
              className="w-full sm:w-auto"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                />
              </svg>
              {t('dataProduct.list.mergeButton')}
            </Button>
          )}

          {/* Filters dropdown */}
          <FilterPanel
            className={searching ? 'hidden' : 'w-full sm:w-auto'}
            testId="data-products-filter"
            forceOpen={tourWantsFilterOpen}
            label={t('dataProduct.list.filtersButton', {
              defaultValue: 'Filters',
            })}
            clearLabel={t('dataProduct.list.clearFilters', {
              defaultValue: 'Clear',
            })}
            activeCount={activeFiltersCount}
            onClear={() => {
              setFilter('all');
              setSelectedTags([]);
              setCurrentPage(1);
            }}
            sections={[
              {
                type: 'radio-list',
                label: t('dataProduct.list.visibilityLabel'),
                value: filter,
                onChange: (v) => {
                  setFilter(v);
                  setCurrentPage(1);
                },
                options: [
                  {
                    value: 'all',
                    label: t('dataProduct.list.all'),
                    dot: null,
                  },
                  {
                    value: 'public',
                    label: t('dataProduct.list.public'),
                    dot: '#059669',
                  },
                  {
                    value: 'teamonly',
                    label: t('dataProduct.list.teamOnly'),
                    dot: '#3b82f6',
                  },
                  {
                    value: 'private',
                    label: t('dataProduct.list.private'),
                    dot: '#9ca3af',
                  },
                ],
              },
              ...(tags.length > 0
                ? [
                    {
                      type: 'custom' as const,
                      label: t('dataProduct.list.filterByTagsLabel'),
                      content: (
                        <div className="flex flex-wrap gap-[6px]">
                          {tags.map((tag) => (
                            <button
                              key={tag.id}
                              onClick={() => {
                                setSelectedTags((prev) =>
                                  prev.includes(tag.id)
                                    ? prev.filter((id) => id !== tag.id)
                                    : [...prev, tag.id]
                                );
                                setCurrentPage(1);
                              }}
                              className={`px-3 py-1.5 rounded-[8px] text-[13px] border transition-colors ${
                                selectedTags.includes(tag.id)
                                  ? 'bg-primary text-white border-primary'
                                  : 'bg-white text-gray-700 border-gray-200 hover:border-primary hover:text-primary'
                              }`}
                            >
                              {tag.name}
                            </button>
                          ))}
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
          />

          {!searching && (
            <div className="w-full sm:w-auto">
              <GridListToggle value={viewMode} onChange={setViewMode} stretch />
            </div>
          )}
        </div>
      </div>

      {searching ? (
        <ListSearchResults q={query} type="data_product" held />
      ) : permissionsLoading ? (
        <div className="bg-white rounded-[16px] border border-gray-200 min-h-[200px] flex items-center justify-center">
          <PageLoader />
        </div>
      ) : (
        <>
          {/* Merge mode banner */}
          {isMergeMode && (
            <div className="mb-5 p-4 bg-amber-50 border border-amber-200 rounded-[10px]">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="flex-1">
                  <h3 className="font-medium text-amber-900 mb-1">
                    {t('dataProduct.list.mergeModeActive')}
                  </h3>
                  <p className="text-sm text-amber-700">
                    {t('dataProduct.list.selectProductsToMerge', {
                      count:
                        selectedProducts.length >= 2
                          ? selectedProducts.length
                          : 2,
                    })}
                  </p>
                </div>
                <div className="flex gap-3">
                  <Button variant="neutral" onClick={toggleMergeMode}>
                    {t('buttons.cancel')}
                  </Button>
                  <Button
                    variant="warning"
                    onClick={() => setModalOpen(true)}
                    disabled={selectedProducts.length < 2}
                  >
                    {t('dataProduct.list.mergeSelectedButton', {
                      count: selectedProducts.length,
                    })}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Tabs */}
          <Tabs
            tabs={[
              {
                key: '2',
                label: t('dataProduct.list.createdByMe'),
                count: (myTabCount as any)?.total_count ?? 0,
              },
              {
                key: thirdTabValue,
                label: thirdTabLabel,
                count: thirdTabCount,
                newCount: isOrgAdmin ? 0 : badgeCounts.team,
              },
              {
                key: 'granted',
                label: t('dataProduct.list.grantedAccess'),
                count: grantedProducts.length,
                newCount: badgeCounts.granted,
              },
            ]}
            activeKey={activeTab}
            formatNew={(count) => t('menu.newPill', { count })}
            onChange={(key) => {
              setActiveTab(key);
              setCurrentPage(1);
              resetMerge();
            }}
          />

          <div data-testid="data-products-list">
            {/* Granted access tab */}
            {activeTab === 'granted' &&
              (grantedProducts.length > 0 ? (
                <>
                  <div
                    className={
                      viewMode === 'grid'
                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
                        : 'flex flex-col gap-3'
                    }
                  >
                    {grantedPageItems.map((req) => (
                      <GrantedProductCard
                        key={req.id}
                        resourceId={req.resource.id}
                        variant={viewMode}
                      />
                    ))}
                  </div>
                  <Pagination
                    currentPage={currentPage}
                    totalItems={grantedTotalCount}
                    pageSize={PAGE_SIZE}
                    onPageChange={setCurrentPage}
                    className="mt-6"
                  />
                </>
              ) : (
                <EmptyState
                  icon={Database}
                  title={
                    query
                      ? t('dataProduct.list.noSearchResults', {
                          query,
                        })
                      : t('dataProduct.list.noGrantedAccess')
                  }
                  description={
                    query
                      ? t('dataProduct.list.tryDifferentSearch')
                      : t('dataProduct.list.noGrantedAccessDesc')
                  }
                />
              ))}

            {/* Card grid */}
            {activeTab !== 'granted' &&
              (currentItems.length > 0 ? (
                <>
                  <div
                    className={
                      viewMode === 'grid'
                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
                        : 'flex flex-col gap-3'
                    }
                  >
                    {currentItems.map((product) => {
                      const canView = hasPermission(
                        product,
                        DataProductScope.view
                      );
                      const canConsume = hasPermission(
                        product,
                        DataProductScope.consume
                      );
                      const canDelete = hasPermission(
                        product,
                        DataProductScope.own
                      );
                      const canEdit =
                        canDelete ||
                        hasPermission(product, DataProductScope.edit);
                      const isAvailable = availableProducts.includes(
                        product.id
                      );
                      const ownerName = getOwnerName(product);
                      const resolvedTags = (product.tags || []).map(
                        (tagId: string) => tagNameMap[tagId] || tagId
                      );

                      return (
                        <ProductCard
                          key={product.id}
                          title={product.name}
                          owner={ownerName}
                          noConsumer={product.consumers || '0'}
                          update={product.last_update || t('shared.unknown')}
                          team={product.team?.name || t('shared.unknown')}
                          tags={resolvedTags}
                          accessType={product.access_type}
                          conformity={product.conformity}
                          productId={product.id}
                          disabled={!canView || (isMergeMode && !isAvailable)}
                          dagStatus={dagStatuses[product.name]}
                          onDelete={
                            canDelete
                              ? () => openDeleteModal(product)
                              : undefined
                          }
                          onEdit={
                            canEdit
                              ? () => setProductToEditId(product.id)
                              : undefined
                          }
                          selectable={isMergeMode && canConsume && isAvailable}
                          isSelected={selectedProducts.some(
                            (i) => i.id === product.id
                          )}
                          onSelect={
                            isMergeMode && canConsume && isAvailable
                              ? () => toggleProductSelection(product)
                              : undefined
                          }
                          variant={viewMode}
                        />
                      );
                    })}
                  </div>

                  {/* Pagination */}
                  <Pagination
                    currentPage={currentPage}
                    totalItems={serverTotalCount}
                    pageSize={PAGE_SIZE}
                    onPageChange={setCurrentPage}
                    className="mt-6"
                  />
                </>
              ) : (
                /* Empty state — tab-aware */
                (() => {
                  const isTeamOrOrgTab = activeTab === thirdTabValue;
                  const emptyTitle = query
                    ? t('dataProduct.list.noSearchResults', {
                        query,
                      })
                    : isTeamOrOrgTab && isOrgAdmin
                      ? t('dataProduct.list.noProductsCreatedByOrg')
                      : isTeamOrOrgTab
                        ? t('dataProduct.list.noProductsCreatedByTeam')
                        : t('dataProduct.list.noProductsCreatedByMe');
                  const emptyDesc = query
                    ? t('dataProduct.list.tryDifferentSearch', {
                        defaultValue: 'Try a different search term.',
                      })
                    : isTeamOrOrgTab && isOrgAdmin
                      ? t('dataProduct.list.noProductsCreatedByOrgDesc')
                      : isTeamOrOrgTab
                        ? t('dataProduct.list.noProductsCreatedByTeamDesc')
                        : t('dataProduct.list.getStartedCreating');

                  return (
                    <EmptyState
                      icon={Database}
                      title={emptyTitle}
                      description={emptyDesc}
                    />
                  );
                })()
              ))}
          </div>
        </>
      )}

      <AddDataProduct
        isOpen={isSidebarOpen || tourWindow.shown}
        onClose={() => {
          // The tour opened it and closes it when it moves on.
          if (tourWindow.shown) return;
          closeSidebar();
          tourWindow.end();
        }}
        pipelineList={pipelineList}
        onCreationSuccess={() => {
          handleCreationSuccess();
          tourWindow.end();
        }}
      />
      <AddLightweightProduct
        isOpen={isLightweightSidebarOpen}
        onClose={closeLightweightSidebar}
        pipelineList={pipelineList}
        onCreationSuccess={handleCreationSuccess}
      />
      <AddMergedProduct
        isOpen={isModalOpen}
        onClose={() => setModalOpen(false)}
        selectedProducts={selectedProducts}
        onCreationSuccess={() => {
          handleCreationSuccess();
          setModalOpen(false);
          resetMerge();
          if (returnToSharing) reloadIfProductCreated();
        }}
      />

      {productToDelete && (
        <DeleteDataProduct
          productId={productToDelete.id}
          dagId={productToDelete.name}
          hideModal={() => setProductToDelete(null)}
          handleCancel={() => setProductToDelete(null)}
          onDeleteError={handleDeleteError}
        />
      )}

      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`dataProduct.actionSuccess.${successAction}`)}
          message={t(`dataProduct.actionSuccess.${successAction}Message`)}
          confirmLabel={t('buttons.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}

      {productToEditId && (
        <EditProductFromList
          productId={productToEditId}
          onClose={() => setProductToEditId(null)}
        />
      )}
    </div>
  );
}
