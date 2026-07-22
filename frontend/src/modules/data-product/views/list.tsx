import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import {
  useGetDataProductsPermissionsQuery,
  useBatchDagStatusMutation,
  useListDataProductsQuery,
} from '../data-product';
import ProductCard from '../components/ProductCard';
import {
  Button,
  Select,
  SelectItem,
  Tab,
  TabGroup,
  TabList,
  MultiSelect,
  MultiSelectItem,
} from '@tremor/react';
import AddDataProduct from './add';
import AddLightweightProduct from './add-lightweight';
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import Link from 'next/link';
import EditDataProduct from './edit';
import MergeDataProduct from './merge';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import PaginatedDataContracts from '@/modules/data-contract/components/paginatedDC';
import { useSelector } from 'react-redux';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { Plus, Filter, TagIcon, Loader2, CheckCircle } from 'lucide-react';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useGetTagsQuery } from '../data-product';
import { useSearch } from '@/common/contexts/SearchContext';
import { motion, AnimatePresence } from 'framer-motion';
import {
  DataProduct,
  DataProductPermission,
  DataProductScope,
} from '../interface';
import { Zap } from 'lucide-react';
import getConfig from 'next/config';
import secureLocalStorage from 'react-secure-storage';

export default function DataProductList() {
  const router = useRouter();
  const { data: currentTeam } = useGetCurrentUserTeamsQuery();
  const currentTeams = currentTeam?.teams.map((team) => team.id) || [];
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(1);

  const { searchQuery } = useSearch();

  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [creationSuccess, setCreationSuccess] = useState(false);

  //  pageSize = -1 means to get all the data
  const { data: pipelineList }: { data?: PaginatedResponse<PipelineData> } =
    useGetAllPipelinesQuery({
      page: 1,
      pageSize: '-1',
    });

  const [filter, setFilter] = useState('All');
  const [activeTab, setActiveTab] = useState('1');
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isLightweightSidebarOpen, setLightweightSidebarOpen] = useState(false);
  const [isEditSidebarOpen, setEditSidebarOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  const [selectedProducts, setSelectedProducts] = useState<any[]>([]);
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);
  const [availableProducts, setAvailableProducts] = useState<string[]>([]);
  const [successAction, setSuccessAction] = useState<
    'update' | 'delete' | null
  >(null);
  const { t } = useTranslation();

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
  const currentUser = useSelector(selectCurrentUser);
  const isOrgAdmin =
    currentUser?.realm_access?.roles?.includes('organization_admin') ?? false;
  const { data, isLoading } = useGetTagsQuery();
  const tags: { id: string; name: string }[] =
    data && Array.isArray(data.tags) ? data.tags : [];

  const { data: DataProduct, isError } = useListDataProductsQuery({
    page: currentPageIndex,
    filter,
    tab: activeTab,
    tags: selectedTags.join(','),
    search: searchQuery,
  });

  const { data: allTabCount } = useListDataProductsQuery({
    page: 1,
    filter,
    tab: '1',
    tags: selectedTags.join(','),
    search: searchQuery,
  });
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
        ?.find(
          (dp_permission: DataProductPermission) =>
            dp_permission.id === product.id
        )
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

    if (!tokens?.accessToken) {
      // eslint-disable-next-line no-console
      console.error('No auth token available for merge availability check');
      return;
    }

    // Only products the user can CONSUME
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
            } catch (err) {
              // eslint-disable-next-line no-console
              console.error('Availability check failed for', p.name, err);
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
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('Batch availability check failed', e);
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

    setTimeout(() => {
      router.reload();
    }, 5000);
  };

  // Compute derived lists for current page (safe even during loading)
  const sortedProducts = [...(DataProduct?.resources || [])].sort(
    (a, b) =>
      new Date(b.creation_date).getTime() - new Date(a.creation_date).getTime()
  );

  const mergeableProducts = useMemo(
    () =>
      (DataProduct?.resources ?? []).filter((p: any) =>
        hasPermission(p, DataProductScope.consume)
      ),
    [DataProduct, hasPermission]
  );

  const canShowMergeButton = mergeableProducts.length >= 2;

  // Updated filtering logic to use searchQuery from context
  const filteredProducts = sortedProducts
    .filter((product) =>
      (product.name ?? '').toLowerCase().includes(searchQuery.toLowerCase())
    )
    .filter((product) => {
      if (filter === 'All') return true;
      if (filter === 'Public') return product.access_type === 'public';
      if (filter === 'Private') return product.access_type === 'private';
      if (filter === 'Team Only') return product.access_type === 'teamonly';
      return false;
    });

  const getOwnerId = (product: DataProduct) => {
    const owner = product.team?.members?.find((m) => m.role === 'owner');
    return owner?.id;
  };

  const tabFilteredProducts = filteredProducts.filter((product) => {
    const ownerId = getOwnerId(product);
    if (activeTab === '1') return true;
    if (activeTab === '2') return currentUser?.id === ownerId;
    if (activeTab === '3') return currentTeams.includes(product.team?.id);
    if (activeTab === '4') return true; // server-filtered by organisation
    return true;
  });

  const currentItems = tabFilteredProducts.slice(
    (currentPage - 1) * 6,
    currentPage * 6
  );

  // Batch DAG status fetching for visible items (hooks must be before any early return)
  const [fetchBatchDagStatus, { data: batchStatusData }] =
    useBatchDagStatusMutation();
  const [dagStatuses, setDagStatuses] = useState<Record<string, string>>({});

  const visibleNames = useMemo(
    () => currentItems.map((p: any) => p.name).filter(Boolean),
    [currentItems]
  );

  // Fire at most once per distinct visible set (no polling)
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
  }, [batchStatusData, setDagStatuses]);

  if (isLoading || permissionsLoading)
    return <p>{t('dataProduct.list.loading')}</p>;
  if (isError || permissionsError)
    return <p>{t('dataProduct.list.errorLoadingData')}</p>;

  const openSidebar = () => setSidebarOpen(true);
  const closeSidebar = () => setSidebarOpen(false);

  const openLightweightSidebar = () => setLightweightSidebarOpen(true);
  const closeLightweightSidebar = () => setLightweightSidebarOpen(false);

  const openEditSidebar = (data: any) => {
    setEditSidebarOpen(true);
    setEditFormData(data);
  };

  const closeEditSidebar = () => {
    setEditSidebarOpen(false);
    setEditFormData({});
  };

  const toggleMergeMode = () => {
    const newMergeMode = !isMergeMode;
    setIsMergeMode(newMergeMode);
    setSelectedProducts([]);
    if (!newMergeMode) {
      setAvailableProducts([]);
    }
  };

  const toggleProductSelection = (product: any) => {
    if (isMergeMode) {
      setSelectedProducts((prevSelected) => {
        const isSelected = prevSelected.some((item) => item.id === product.id);
        return isSelected
          ? prevSelected.filter((item) => item.id !== product.id)
          : [...prevSelected, product];
      });
    }
  };

  const handleOpenModal = () => setModalOpen(true);
  const handleCloseModal = () => setModalOpen(false);

  return (
    <div className="min-h-screen bg-gray-50/30">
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
                      <Loader2 className="w-8 h-8 text-primary-600" />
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
                    ? 'Your data product has been successfully created. The page will refresh automatically in a few seconds.'
                    : 'Please wait while we create your data product...'}
                </motion.p>

                {creationSuccess && (
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: '100%' }}
                    transition={{ duration: 5, ease: 'linear' }}
                    className="h-2 bg-green-200 rounded-full overflow-hidden"
                  >
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: '100%' }}
                      transition={{ duration: 5, ease: 'linear' }}
                      className="h-full bg-green-500 rounded-full"
                    />
                  </motion.div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2">
              <p className="text-gray-600 text-lg md:text-xl">
                {t('dataProduct.list.description')}
              </p>
            </div>

            <div className="flex-shrink-0 flex items-center gap-3">
              <div className="flex gap-3">
                <button
                  onClick={openSidebar}
                  disabled={isCreatingProduct}
                  className="flex items-center gap-4 p-2 bg-transparent border-none cursor-pointer hover:bg-gray-50 rounded-sm transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="w-8 h-8 bg-primary-200 rounded-md flex items-center justify-center">
                    <Plus
                      size={50}
                      className="text-primary"
                      strokeWidth={2.5}
                    />
                  </div>
                  <span className="text-base font-medium text-primary-600">
                    {t('dataProduct.list.addNewDataProduct')}
                  </span>
                </button>

                <button
                  onClick={openLightweightSidebar}
                  disabled={isCreatingProduct}
                  className="flex items-center gap-4 p-2 bg-transparent border-none cursor-pointer hover:bg-gray-50 rounded-sm transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  data-testid="lightweight-open-button"
                >
                  <div className="w-8 h-8 bg-primary-200 rounded-md flex items-center justify-center">
                    <Zap size={50} className="text-primary" strokeWidth={2.5} />
                  </div>
                  <span className="text-base font-medium text-primary-600">
                    {t('dataProduct.list.lightweightButton') ||
                      'Create Lightweight'}
                  </span>
                </button>
              </div>

              {canShowMergeButton && !isMergeMode && (
                <button
                  onClick={toggleMergeMode}
                  disabled={isCreatingProduct}
                  className="inline-flex items-center gap-2 px-4 py-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-all duration-200 text-sm font-medium border border-gray-200 hover:border-gray-300 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Merge multiple data products"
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
                  <span className="hidden sm:inline">
                    {t('dataProduct.list.mergeButton')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-8">
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-3">
                <TagIcon className="w-4 h-4 text-gray-500" />
                <label className="text-sm font-medium text-gray-700">
                  {t('dataProduct.list.filterByTagsLabel')}
                </label>
              </div>
              <MultiSelect
                value={selectedTags}
                onValueChange={(newTags) => setSelectedTags(newTags)}
                placeholder={t('dataProduct.list.searchByTagPlaceholder')}
                className="w-full"
                disabled={isCreatingProduct}
              >
                {tags.map((tag) => (
                  <MultiSelectItem key={tag.id} value={tag.id}>
                    {tag.name}
                  </MultiSelectItem>
                ))}
              </MultiSelect>
            </div>

            <div className="lg:w-64">
              <div className="flex items-center gap-2 mb-3">
                <Filter className="w-4 h-4 text-gray-500" />
                <label className="text-sm font-medium text-gray-700">
                  {t('dataProduct.list.accessTypeLabel')}
                </label>
              </div>
              <Select
                className="w-full"
                value={filter}
                onValueChange={setFilter}
                placeholder={t('dataProduct.list.selectAccessTypePlaceholder')}
                disabled={isCreatingProduct}
              >
                <SelectItem value="All">{t('dataProduct.list.all')}</SelectItem>
                <SelectItem value="Public">
                  {t('dataProduct.list.public')}
                </SelectItem>
                <SelectItem value="Team Only">
                  {t('dataProduct.list.teamOnly')}
                </SelectItem>
                <SelectItem value="Private">
                  {t('dataProduct.list.private')}
                </SelectItem>
              </Select>
            </div>
          </div>
        </div>

        {isMergeMode && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl">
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
                {/* Cancel */}
                <Button
                  onClick={toggleMergeMode}
                  disabled={isCreatingProduct}
                  className="bg-gray-500 hover:bg-gray-600 border-0 text-white font-medium px-4 py-2 rounded-lg transition-colors text-sm disabled:opacity-50"
                >
                  {t('dataProduct.list.cancelButton')}
                </Button>

                {/* Merge */}
                <Button
                  onClick={handleOpenModal}
                  className="bg-amber-600 hover:bg-amber-700 text-white border-0 font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                  disabled={selectedProducts.length < 2 || isCreatingProduct}
                >
                  {t('dataProduct.list.mergeSelectedButton', {
                    count: selectedProducts.length,
                  })}
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="mb-8">
          <TabGroup defaultIndex={0}>
            <TabList
              variant="line"
              className="border-b border-gray-200 bg-white rounded-t-xl px-6"
            >
              <Tab
                value="1"
                className="px-6 py-4 text-sm font-medium transition-colors hover:text-primary data-[selected]:text-primary data-[selected]:border-primary"
                onClick={() => {
                  if (!isCreatingProduct) {
                    setActiveTab('1');
                    setCurrentPage(1);
                  }
                  if (isMergeMode) {
                    setIsMergeMode(false);
                    setSelectedProducts([]);
                    setAvailableProducts([]);
                  }
                }}
              >
                <span className="flex items-center gap-2">
                  {t('dataProduct.list.all')}
                  <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                    {(allTabCount as any)?.total_count ?? 0}
                  </span>
                </span>
              </Tab>
              <Tab
                value="2"
                className="px-6 py-4 text-sm font-medium transition-colors hover:text-primary data-[selected]:text-primary data-[selected]:border-primary"
                onClick={() => {
                  if (!isCreatingProduct) {
                    setActiveTab('2');
                    setCurrentPage(1);
                  }
                  if (isMergeMode) {
                    setIsMergeMode(false);
                    setSelectedProducts([]);
                    setAvailableProducts([]);
                  }
                }}
              >
                <span className="flex items-center gap-2">
                  {t('dataProduct.list.createdByMe')}
                  <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                    {(myTabCount as any)?.total_count ?? 0}
                  </span>
                </span>
              </Tab>
              {isOrgAdmin ? (
                <Tab
                  value="4"
                  className="px-6 py-4 text-sm font-medium transition-colors hover:text-primary data-[selected]:text-primary data-[selected]:border-primary"
                  onClick={() => {
                    if (!isCreatingProduct) {
                      setActiveTab('4');
                      setCurrentPage(1);
                    }
                    if (isMergeMode) {
                      setIsMergeMode(false);
                      setSelectedProducts([]);
                      setAvailableProducts([]);
                    }
                  }}
                >
                  <span className="flex items-center gap-2">
                    {t('dataProduct.list.createdByOrganisation')}
                    <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                      {(orgTabCount as any)?.total_count ?? 0}
                    </span>
                  </span>
                </Tab>
              ) : (
                <Tab
                  value="3"
                  className="px-6 py-4 text-sm font-medium transition-colors hover:text-primary data-[selected]:text-primary data-[selected]:border-primary"
                  onClick={() => {
                    if (!isCreatingProduct) {
                      setActiveTab('3');
                      setCurrentPage(1);
                    }
                    if (isMergeMode) {
                      setIsMergeMode(false);
                      setSelectedProducts([]);
                      setAvailableProducts([]);
                    }
                  }}
                >
                  <span className="flex items-center gap-2">
                    {t('dataProduct.list.createdByTeam')}
                    <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                      {(teamTabCount as any)?.total_count ?? 0}
                    </span>
                  </span>
                </Tab>
              )}
            </TabList>
          </TabGroup>
        </div>

        {searchQuery && (
          <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl">
            <p className="text-blue-800">
              <span className="font-semibold">
                {tabFilteredProducts.length}
              </span>{' '}
              {t('dataProduct.list.resultsFoundFor')}{' '}
              <span className="font-semibold">"{searchQuery}"</span>
            </p>
          </div>
        )}

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          {currentItems.length > 0 ? (
            <>
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {currentItems.map((product) => {
                    const canEdit = hasPermission(
                      product,
                      DataProductScope.edit
                    );
                    const canView = hasPermission(
                      product,
                      DataProductScope.view
                    );
                    const canConsume = hasPermission(
                      product,
                      DataProductScope.consume
                    );
                    const isAvailable = availableProducts.includes(product.id);
                    return (
                      <div key={product.id} className="group">
                        <Link href={`/data-products/${product.id}`}>
                          <div className="transform transition-all duration-200 hover:scale-[1.02] hover:shadow-lg">
                            <ProductCard
                              title={product.name}
                              organization={product.organization || 'Unknown'}
                              noConsumer={product.consumers || '0'}
                              update={product.last_update || 'Unknown'}
                              team={product.team?.name || 'Unknown'}
                              edit={
                                canEdit
                                  ? () => openEditSidebar(product)
                                  : undefined
                              }
                              productId={product.id}
                              disabled={
                                !canView ||
                                isCreatingProduct ||
                                (isMergeMode && !isAvailable)
                              }
                              dagStatus={dagStatuses[product.name]}
                              selectable={
                                isMergeMode &&
                                canConsume &&
                                isAvailable &&
                                !isCreatingProduct
                              }
                              {...(isMergeMode &&
                                canConsume &&
                                isAvailable &&
                                !isCreatingProduct && {
                                  isSelected: selectedProducts.some(
                                    (item) => item.id === product.id
                                  ),
                                  onSelect: () =>
                                    toggleProductSelection(product),
                                })}
                            />
                          </div>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-gray-100 bg-gray-50/50 px-6 py-4">
                <PaginatedDataContracts
                  page={DataProduct?.page}
                  totalPages={DataProduct?.total_pages}
                  setCurrentPageIndex={setCurrentPageIndex}
                />
              </div>
            </>
          ) : (
            <div className="text-center py-16">
              <div className="w-24 h-24 mx-auto mb-6 bg-gray-100 rounded-full flex items-center justify-center">
                <Plus className="w-12 h-12 text-gray-400" />
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">
                {t('dataProduct.list.noDataProductsFound')}
              </h3>
              <p className="text-gray-600 mb-6 max-w-md mx-auto">
                {searchQuery
                  ? t('dataProduct.list.noSearchResults', { searchQuery })
                  : t('dataProduct.list.getStartedCreating')}
              </p>
              {!searchQuery && (
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <button
                    onClick={openSidebar}
                    disabled={isCreatingProduct}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white font-semibold rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Plus size={16} />
                    {t('dataProduct.list.createDataProductButton')}
                  </button>
                  <button
                    onClick={openLightweightSidebar}
                    disabled={isCreatingProduct}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-primary hover:bg-primary/90 text-white font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    data-testid="lightweight-open-button"
                  >
                    <Zap size={16} />
                    {t('dataProduct.list.lightweightButton') ||
                      'Create Lightweight'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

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

      <EditDataProduct
        formDataInput={editFormData}
        isOpen={isEditSidebarOpen}
        onClose={closeEditSidebar}
        onSuccess={() => setSuccessAction('update')}
      />

      <MergeDataProduct
        selectedProducts={selectedProducts}
        isMergeButtonDisabled={selectedProducts.length < 2}
        handleOpenModal={handleOpenModal}
        isModalOpen={isModalOpen}
        handleCloseModal={handleCloseModal}
      />

      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`dataProduct.actionSuccess.${successAction}`)}
          message={t(`dataProduct.actionSuccess.${successAction}Message`)}
          confirmLabel={t('dataProduct.actionSuccess.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
}
