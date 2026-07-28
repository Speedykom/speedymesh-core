import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import {
  useGetDataProductsPermissionsQuery,
  useBatchDagStatusMutation,
  useListDataProductsQuery,
  useGetDataProductQuery,
} from '../data-product';
import ProductCard from '../components/ProductCard';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import { Button } from '@tremor/react';
import AddDataProduct from './add';
import AddLightweightProduct from './add-lightweight';
import { Delete as DeleteDataProduct } from './delete';
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import MergeDataProduct from './merge';
import { useSelector } from 'react-redux';
import { useModal } from '@/common/hooks/use-modal';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import {
  Plus,
  Zap,
  Loader2,
  CheckCircle,
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Database,
  X,
} from 'lucide-react';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useGetTagsQuery } from '../data-product';
import { useSearch } from '@/common/contexts/SearchContext';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DataProduct,
  DataProductPermission,
  DataProductScope,
} from '../interface';
import getConfig from 'next/config';
import secureLocalStorage from 'react-secure-storage';

function GrantedProductCard({ resourceId }: { resourceId: string }) {
  const { data: product, isLoading } = useGetDataProductQuery(resourceId, {
    skip: !resourceId,
  });

  if (isLoading) {
    return (
      <div className="rounded-[8px] bg-white border border-[#EBE6E8] animate-pulse">
        <div className="px-[25px] pt-[25px] pb-[25px] flex flex-col gap-4">
          <div className="h-4 bg-[#f5f3f4] rounded w-24" />
          <div className="h-6 bg-[#f5f3f4] rounded w-3/4" />
          <div className="h-4 bg-[#f5f3f4] rounded w-1/2" />
          <div className="h-4 bg-[#f5f3f4] rounded w-2/3" />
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
      update={product.last_update || 'Unknown'}
      team={product.team?.name || 'Unknown'}
      tags={[]}
      productId={product.id}
      disabled={false}
    />
  );
}

export default function DataProductList() {
  const router = useRouter();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const filtersRef = useRef<HTMLDivElement>(null);

  const { searchQuery, setSearchQuery } = useSearch();
  const [localSearch, setLocalSearch] = useState(searchQuery);

  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [creationSuccess, setCreationSuccess] = useState(false);

  const { data: pipelineList }: { data?: PaginatedResponse<PipelineData> } =
    useGetAllPipelinesQuery({ page: 1, pageSize: '-1' });

  const [filter, setFilter] = useState('all');
  const [activeTab, setActiveTab] = useState('2');
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isLightweightSidebarOpen, setLightweightSidebarOpen] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<any[]>([]);
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);
  const [availableProducts, setAvailableProducts] = useState<string[]>([]);

  const { t } = useTranslation();
  const { showModal, hideModal } = useModal();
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
    setSearchQuery(localSearch);
  }, [localSearch, setSearchQuery]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        filtersRef.current &&
        !filtersRef.current.contains(e.target as Node)
      ) {
        setShowFilters(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const { data: DataProduct, isError } = useListDataProductsQuery({
    page: currentPage,
    filter,
    tab: activeTab,
    tags: selectedTags.join(','),
    search: searchQuery,
  });

  const { data: myAccessRequests } = useGetMyAccessRequestsQuery();
  const grantedProducts = useMemo(
    () =>
      (myAccessRequests?.requests ?? []).filter((r) => r.status === 'APPROVED'),
    [myAccessRequests]
  );

  const PAGE_SIZE = 6;
  const grantedTotalCount = grantedProducts.length;
  const grantedTotalPages = Math.ceil(grantedTotalCount / PAGE_SIZE) || 1;
  const grantedPageItems = grantedProducts.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const { data: myTabCount } = useListDataProductsQuery({
    page: 1,
    filter,
    tab: '2',
    tags: selectedTags.join(','),
    search: searchQuery,
  });
  const { data: teamTabCount } = useListDataProductsQuery({
    page: 1,
    filter,
    tab: '3',
    tags: selectedTags.join(','),
    search: searchQuery,
  });
  const { data: orgTabCount } = useListDataProductsQuery({
    page: 1,
    filter,
    tab: '4',
    tags: selectedTags.join(','),
    search: searchQuery,
  });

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

    const { publicRuntimeConfig } = getConfig();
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
                `${publicRuntimeConfig.NEXT_PUBLIC_BASE_URL}/api/process/datasource/${encodeURIComponent(p.name)}/`,
                { headers: { Authorization: `Bearer ${tokens.accessToken}` } }
              );
              if (!resp.ok) return null;
              const data = await resp.json();
              return data?.last_segment ? p.id : null;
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
    setIsCreatingProduct(true);
    setCreationSuccess(true);
    setSidebarOpen(false);
    setTimeout(() => router.reload(), 5000);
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
    .filter((p) =>
      (p.name ?? '').toLowerCase().includes(searchQuery.toLowerCase())
    )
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

  if (permissionsLoading)
    return (
      <p className="p-8 text-[#6b7280]">{t('dataProduct.list.loading')}</p>
    );
  if (isError || permissionsError)
    return (
      <p className="p-8 text-red-500">
        {t('dataProduct.list.errorLoadingData')}
      </p>
    );

  const activeFiltersCount = (filter !== 'all' ? 1 : 0) + selectedTags.length;

  const openSidebar = () => setSidebarOpen(true);
  const closeSidebar = () => setSidebarOpen(false);
  const openLightweightSidebar = () => setLightweightSidebarOpen(true);
  const closeLightweightSidebar = () => setLightweightSidebarOpen(false);

  const openDeleteModal = (product: DataProduct) => {
    showModal({
      title: t('dataProduct.delete.title'),
      Component: () => (
        <DeleteDataProduct
          productId={product.id}
          dagId={product.name}
          hideModal={hideModal}
          handleCancel={hideModal}
        />
      ),
    });
  };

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

  const totalPages = Math.ceil(serverTotalCount / 6) || 1;

  const activeTotalPages =
    activeTab === 'granted' ? grantedTotalPages : totalPages;

  const getPageNumbers = () => {
    const pages: (number | '...')[] = [];
    if (activeTotalPages <= 7) {
      for (let i = 1; i <= activeTotalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push('...');
      for (
        let i = Math.max(2, currentPage - 1);
        i <= Math.min(activeTotalPages - 1, currentPage + 1);
        i++
      )
        pages.push(i);
      if (currentPage < activeTotalPages - 2) pages.push('...');
      pages.push(activeTotalPages);
    }
    return pages;
  };

  const btnBase =
    'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="min-h-full px-8 py-6">
      {/* Creation success overlay */}
      <AnimatePresence>
        {isCreatingProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[10000] flex items-center justify-center"
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="bg-white rounded-2xl p-8 shadow-2xl max-w-md mx-4"
            >
              <div className="text-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: 0.2 }}
                  className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4"
                >
                  {creationSuccess ? (
                    <CheckCircle className="w-8 h-8 text-green-600" />
                  ) : (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{
                        duration: 1,
                        repeat: Infinity,
                        ease: 'linear',
                      }}
                    >
                      <Loader2 className="w-8 h-8 text-[#56a09a]" />
                    </motion.div>
                  )}
                </motion.div>
                <motion.h3
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.3 }}
                  className="text-xl font-semibold text-gray-900 mb-2"
                >
                  {creationSuccess
                    ? 'Data Product Created!'
                    : 'Creating Data Product...'}
                </motion.h3>
                <motion.p
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.4 }}
                  className="text-gray-600 mb-4"
                >
                  {creationSuccess
                    ? 'Your data product has been successfully created. The page will refresh automatically.'
                    : 'Please wait while we create your data product...'}
                </motion.p>
                {creationSuccess && (
                  <div className="h-2 bg-green-100 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: '100%' }}
                      transition={{ duration: 5, ease: 'linear' }}
                      className="h-full bg-green-500 rounded-full"
                    />
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Page title */}
      <div className="mb-6">
        <h1 className="text-[32px] font-normal leading-[48px] text-[#111827]">
          {t('dataProduct.list.title', { defaultValue: 'Data Products' })}
        </h1>
        <p className="text-[16px] text-[#6b7280] leading-6">
          {t('dataProduct.list.description')}
        </p>
      </div>

      {/* Search + action buttons */}
      <div className="flex items-center gap-3 mb-5">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('dataProduct.list.searchPlaceholder', {
              defaultValue: 'Search for data products by name',
            })}
            className="w-full h-[41px] pl-10 pr-4 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#56a09a]/20 focus:border-[#56a09a] transition-colors"
            disabled={isCreatingProduct}
          />
        </div>

        {/* Add New */}
        <button
          onClick={openSidebar}
          disabled={isCreatingProduct}
          className="flex items-center gap-2 h-[40px] px-5 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] rounded-[10px] transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          {t('dataProduct.list.addNewDataProduct')}
        </button>

        {/* Lightweight */}
        <button
          onClick={openLightweightSidebar}
          disabled={isCreatingProduct}
          data-testid="lightweight-open-button"
          className="flex items-center gap-2 h-[40px] px-5 bg-white border border-[#e5e7eb] text-[#1f2937] text-[14px] rounded-[10px] hover:bg-gray-50 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Zap className="w-4 h-4" />
          {t('dataProduct.list.lightweightButton')}
        </button>

        {/* Merge */}
        {canShowMergeButton && !isMergeMode && (
          <button
            onClick={toggleMergeMode}
            disabled={isCreatingProduct}
            className="flex items-center gap-2 h-[40px] px-5 bg-white border border-[#e5e7eb] text-[#1f2937] text-[14px] rounded-[10px] hover:bg-gray-50 transition-colors whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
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
          </button>
        )}

        {/* Filters dropdown */}
        <div className="relative" ref={filtersRef}>
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center gap-2 h-[40px] px-4 border rounded-[10px] text-[14px] transition-colors whitespace-nowrap ${
              activeFiltersCount > 0
                ? 'bg-[#eff6f5] border-[#56a09a] text-[#56a09a]'
                : 'bg-white border-[#e5e7eb] text-[#374151] hover:bg-[#f9fafb]'
            }`}
          >
            <SlidersHorizontal className="w-[16px] h-[16px]" />
            {t('dataProduct.list.filtersButton', { defaultValue: 'Filters' })}
            {activeFiltersCount > 0 && (
              <span className="ml-1 w-5 h-5 rounded-full bg-[#56a09a] text-white text-[11px] flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </button>

          {showFilters && (
            <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-[#e5e7eb] rounded-[14px] shadow-xl z-[30] overflow-hidden">
              {/* Panel header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#f3f4f6]">
                <span className="text-[13px] font-semibold text-[#111827]">
                  {t('dataProduct.list.filtersButton', {
                    defaultValue: 'Filters',
                  })}
                </span>
                {activeFiltersCount > 0 && (
                  <button
                    onClick={() => {
                      setFilter('all');
                      setSelectedTags([]);
                      setCurrentPage(1);
                    }}
                    className="flex items-center gap-1 text-[12px] text-[#56a09a] hover:text-[#4a908a]"
                  >
                    <X className="w-3 h-3" />
                    {t('dataProduct.list.clearFilters', {
                      defaultValue: 'Clear',
                    })}
                  </button>
                )}
              </div>

              <div className="p-4 flex flex-col gap-5">
                {/* Access Type */}
                <div>
                  <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                    {t('dataProduct.list.accessTypeLabel')}
                  </p>
                  <div className="flex flex-col gap-[2px]">
                    {(
                      [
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
                      ] as {
                        value: string;
                        label: string;
                        dot: string | null;
                      }[]
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => {
                          setFilter(opt.value);
                          setCurrentPage(1);
                          setShowFilters(false);
                        }}
                        className={`flex items-center w-full px-3 py-2 rounded-[8px] text-[13px] transition-colors ${
                          filter === opt.value
                            ? 'bg-[#eff6f5] text-[#56a09a]'
                            : 'text-[#374151] hover:bg-[#f9fafb]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          {opt.dot && (
                            <span
                              className="w-2 h-2 rounded-full flex-shrink-0"
                              style={{ backgroundColor: opt.dot }}
                            />
                          )}
                          {opt.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {tags.length > 0 && (
                  <>
                    <div className="h-px bg-[#f3f4f6]" />

                    {/* Tags */}
                    <div>
                      <p className="text-[11px] font-semibold text-[#9ca3af] uppercase tracking-wide mb-2">
                        {t('dataProduct.list.filterByTagsLabel')}
                      </p>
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
                                ? 'bg-[#56a09a] text-white border-[#56a09a]'
                                : 'bg-white text-[#374151] border-[#e5e7eb] hover:border-[#56a09a] hover:text-[#56a09a]'
                            }`}
                          >
                            {tag.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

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
                    selectedProducts.length >= 2 ? selectedProducts.length : 2,
                })}
              </p>
            </div>
            <div className="flex gap-3">
              <Button
                onClick={toggleMergeMode}
                disabled={isCreatingProduct}
                className="bg-gray-500 hover:bg-gray-600 border-0 text-white font-medium px-4 py-2 rounded-[8px] text-sm disabled:opacity-50"
              >
                {t('dataProduct.list.cancelButton')}
              </Button>
              <Button
                onClick={() => setModalOpen(true)}
                disabled={selectedProducts.length < 2 || isCreatingProduct}
                className="bg-amber-600 hover:bg-amber-700 text-white border-0 font-medium px-4 py-2 rounded-[8px] text-sm disabled:opacity-50 disabled:cursor-not-allowed"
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
      <div className="flex items-center gap-1 border-b border-[#EBE6E8] mb-6">
        {[
          {
            value: '2',
            label: t('dataProduct.list.createdByMe'),
            count: (myTabCount as any)?.total_count ?? 0,
          },
          { value: thirdTabValue, label: thirdTabLabel, count: thirdTabCount },
          {
            value: 'granted',
            label: t('dataProduct.list.grantedAccess'),
            count: grantedProducts.length,
          },
        ].map((tab) => (
          <button
            key={tab.value}
            onClick={() => {
              if (!isCreatingProduct) {
                setActiveTab(tab.value);
                setCurrentPage(1);
              }
              resetMerge();
            }}
            className={`flex items-center gap-2 px-4 py-2.5 text-[14px] font-medium border-b-2 -mb-px transition-colors ${
              activeTab === tab.value
                ? 'border-[#56A09A] text-[#56A09A]'
                : 'border-transparent text-[#717171] hover:text-[#0B0B0B]'
            }`}
          >
            {tab.label}
            <span
              className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold ${
                activeTab === tab.value
                  ? 'bg-[#56A09A] text-white'
                  : 'bg-gray-100 text-[#717171]'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Granted access tab */}
      {activeTab === 'granted' &&
        (grantedProducts.length > 0 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {grantedPageItems.map((req) => (
                <GrantedProductCard key={req.id} resourceId={req.resource.id} />
              ))}
            </div>

            {grantedTotalCount > PAGE_SIZE && (
              <div className="flex items-center justify-between mt-6">
                <p className="text-[13px] text-[#6b7280]">
                  {t('pagination.showing')}{' '}
                  <span className="font-medium text-[#1f2937]">
                    {(currentPage - 1) * PAGE_SIZE + 1}–
                    {Math.min(currentPage * PAGE_SIZE, grantedTotalCount)}
                  </span>{' '}
                  {t('pagination.of')}{' '}
                  <span className="font-medium text-[#1f2937]">
                    {grantedTotalCount}
                  </span>{' '}
                  {t('pagination.results')}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => p - 1)}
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
                        onClick={() => setCurrentPage(p)}
                        className={`${btnBase} ${
                          p === currentPage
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
                    disabled={currentPage === grantedTotalPages}
                    onClick={() => setCurrentPage((p) => p + 1)}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
            <div className="flex flex-col items-center text-center w-[437px] px-6">
              <div className="w-24 h-24 bg-[#eff6f5] rounded-[16px] flex items-center justify-center mb-8">
                <Database className="w-12 h-12 text-[#56a09a]" />
              </div>
              <h3
                className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
                style={{ letterSpacing: '-0.6px' }}
              >
                {t('dataProduct.list.noGrantedAccess')}
              </h3>
              <p className="text-[15px] text-[#6b7280] leading-6">
                {t('dataProduct.list.noGrantedAccessDesc')}
              </p>
            </div>
          </div>
        ))}

      {/* Card grid */}
      {activeTab !== 'granted' &&
        (currentItems.length > 0 ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {currentItems.map((product) => {
                const canView = hasPermission(product, DataProductScope.view);
                const canConsume = hasPermission(
                  product,
                  DataProductScope.consume
                );
                const canDelete = hasPermission(product, DataProductScope.own);
                const isAvailable = availableProducts.includes(product.id);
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
                    update={product.last_update || 'Unknown'}
                    team={product.team?.name || 'Unknown'}
                    tags={resolvedTags}
                    productId={product.id}
                    disabled={
                      !canView ||
                      isCreatingProduct ||
                      (isMergeMode && !isAvailable)
                    }
                    dagStatus={dagStatuses[product.name]}
                    onDelete={
                      canDelete ? () => openDeleteModal(product) : undefined
                    }
                    selectable={
                      isMergeMode &&
                      canConsume &&
                      isAvailable &&
                      !isCreatingProduct
                    }
                    isSelected={selectedProducts.some(
                      (i) => i.id === product.id
                    )}
                    onSelect={
                      isMergeMode &&
                      canConsume &&
                      isAvailable &&
                      !isCreatingProduct
                        ? () => toggleProductSelection(product)
                        : undefined
                    }
                  />
                );
              })}
            </div>

            {/* Pagination */}
            {serverTotalCount > 6 && (
              <div className="flex items-center justify-between mt-6">
                <p className="text-[13px] text-[#6b7280]">
                  {t('pagination.showing')}{' '}
                  <span className="font-medium text-[#1f2937]">
                    {(currentPage - 1) * 6 + 1}–
                    {Math.min(currentPage * 6, serverTotalCount)}
                  </span>{' '}
                  {t('pagination.of')}{' '}
                  <span className="font-medium text-[#1f2937]">
                    {serverTotalCount}
                  </span>{' '}
                  {t('pagination.results')}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#56a09a] hover:text-[#56a09a]`}
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => p - 1)}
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
                        onClick={() => setCurrentPage(p)}
                        className={`${btnBase} ${
                          p === currentPage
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
                    disabled={currentPage === activeTotalPages}
                    onClick={() => setCurrentPage((p) => p + 1)}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Empty state — tab-aware */
          (() => {
            const isTeamOrOrgTab = activeTab === thirdTabValue;
            const emptyTitle = localSearch
              ? t('dataProduct.list.noSearchResults', {
                  searchQuery: localSearch,
                })
              : isTeamOrOrgTab && isOrgAdmin
                ? t('dataProduct.list.noProductsCreatedByOrg')
                : isTeamOrOrgTab
                  ? t('dataProduct.list.noProductsCreatedByTeam')
                  : t('dataProduct.list.noProductsCreatedByMe');
            const emptyDesc = localSearch
              ? t('dataProduct.list.tryDifferentSearch', {
                  defaultValue: 'Try a different search term.',
                })
              : isTeamOrOrgTab && isOrgAdmin
                ? t('dataProduct.list.noProductsCreatedByOrgDesc')
                : isTeamOrOrgTab
                  ? t('dataProduct.list.noProductsCreatedByTeamDesc')
                  : t('dataProduct.list.getStartedCreating');

            return (
              <div className="bg-white rounded-[16px] border border-[#e5e7eb] overflow-hidden min-h-[463px] flex items-center justify-center">
                <div className="flex flex-col items-center text-center w-[437px] px-6">
                  <div className="w-24 h-24 bg-[#eff6f5] rounded-[16px] flex items-center justify-center mb-8">
                    <Database className="w-12 h-12 text-[#56a09a]" />
                  </div>
                  <h3
                    className="text-[24px] font-normal leading-8 text-[#1f2937] mb-4"
                    style={{ letterSpacing: '-0.6px' }}
                  >
                    {emptyTitle}
                  </h3>
                  <p className="text-[15px] text-[#6b7280] leading-6">
                    {emptyDesc}
                  </p>
                </div>
              </div>
            );
          })()
        ))}

      <AddDataProduct
        isOpen={isSidebarOpen}
        onClose={closeSidebar}
        pipelineList={pipelineList}
        onCreationSuccess={handleCreationSuccess}
      />
      <AddLightweightProduct
        isOpen={isLightweightSidebarOpen}
        onClose={closeLightweightSidebar}
        pipelineList={pipelineList}
        onCreationSuccess={handleCreationSuccess}
      />
      <MergeDataProduct
        selectedProducts={selectedProducts}
        isMergeButtonDisabled={selectedProducts.length < 2}
        handleOpenModal={() => setModalOpen(true)}
        isModalOpen={isModalOpen}
        handleCloseModal={() => setModalOpen(false)}
      />
    </div>
  );
}
