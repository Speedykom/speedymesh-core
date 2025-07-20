import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useListDataProductsQuery } from '../data-product';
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
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import Link from 'next/link';
import EditDataProduct from './edit';
import MergeDataProduct from './merge';
import { useGetUserRolesQuery } from '@modules/user/user';
import PaginatedDataContracts from '@/modules/data-contract/components/paginatedDC';
import { useSelector } from 'react-redux';
import type {
  PaginatedResponse,
  PipelineData,
} from '@/modules/pipeline/interface';
import { Plus, Filter, TagIcon } from 'lucide-react';
import { selectCurrentUser, selectCurrentUserId } from '@/modules/auth/auth';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useGetTagsQuery } from '../data-product';
import { useSearch } from '@/common/context/SearchContext';

export default function DataProductList() {
  const currentUserId = useSelector(selectCurrentUserId);
  const { data: currentTeam } = useGetCurrentUserTeamsQuery();
  const currentTeams = currentTeam?.teams.map((team) => team.id) || [];
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(1);

  const { searchQuery } = useSearch();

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
  const [isEditSidebarOpen, setEditSidebarOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  const [selectedProducts, setSelectedProducts] = useState<any[]>([]);
  const [isMergeMode, setIsMergeMode] = useState(false);
  const [isModalOpen, setModalOpen] = useState(false);
  const { t } = useTranslation();
  const currentUser = useSelector(selectCurrentUser);

  const { data, isLoading } = useGetTagsQuery();
  const tags: { id: string; name: string }[] =
    data && Array.isArray(data.tags) ? data.tags : [];

  const {
    data: rolesData,
    isLoading: rolesLoading,
    isError: rolesError,
  } = useGetUserRolesQuery();

  const { data: DataProduct, isError } = useListDataProductsQuery({
    page: currentPageIndex,
    filter,
    tab: activeTab,
    tags: selectedTags.join(','),
  });

  if (isLoading || rolesLoading) return <p>{t('dataProductList.loading')}</p>;
  if (isError || rolesError)
    return <p>{t('dataProductList.errorLoadingData')}</p>;

  const sortedProducts = [...(DataProduct?.resources || [])].sort(
    (a, b) =>
      new Date(b.creation_date).getTime() - new Date(a.creation_date).getTime()
  );

  const hasRole = (role: string) => rolesData?.roles?.includes(role);

  const mergeableProducts = sortedProducts.filter(
    (product) =>
      hasRole(`${product.id}_owner`) ||
      hasRole(`${product.id}_editor`) ||
      hasRole(`${product.id}_consumer`)
  );

  const canShowMergeButton = mergeableProducts.length >= 2;

  // Updated filtering logic to use searchQuery from context
  const filteredProducts = sortedProducts
    .filter((product) =>
      product.name.toLowerCase().includes(searchQuery.toLowerCase())
    )
    .filter((product) => {
      if (filter === 'All') return true;
      if (filter === 'Public') return product.access_type === 'public';
      if (filter === 'Private') return product.access_type === 'private';
      if (filter === 'Team Only') return product.access_type === 'teamonly';
      return false;
    });

  const tabFilteredProducts = filteredProducts.filter((product) => {
    if (activeTab === '1') return true;
    if (activeTab === '2') return currentUser?.id === product.owner_id;
    if (activeTab === '3') return currentTeams.includes(product.team_id);
    return true;
  });

  const currentItems = tabFilteredProducts.slice(
    (currentPage - 1) * 6,
    currentPage * 6
  );

  const openSidebar = () => setSidebarOpen(true);
  const closeSidebar = () => setSidebarOpen(false);

  const openEditSidebar = (data: any) => {
    setEditSidebarOpen(true);
    setEditFormData(data);
  };

  const closeEditSidebar = () => {
    setEditSidebarOpen(false);
    setEditFormData({});
  };

  const toggleMergeMode = () => {
    setIsMergeMode((prev) => !prev);
    setSelectedProducts([]);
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

  const canEditProduct = (product: any) => {
    const isEditor = hasRole(`${product.id}_editor`);
    const isOwner = hasRole(`${product.id}_owner`);
    const isConsumer = hasRole(`${product.id}_consumer`);

    if (
      product.access_type === 'private' ||
      product.owner_id === currentUserId
    ) {
      return isOwner;
    } else if (product.access_type === 'teamonly') {
      return isConsumer;
    } else if (product.access_type === 'public') {
      return isEditor;
    }
    return false;
  };

  const canViewProduct = (product: any) => {
    const isOwner = hasRole(`${product.id}_owner`);
    const isConsumer = hasRole(`${product.id}_consumer`);

    if (product.access_type === 'private') return isOwner;
    if (product.access_type === 'teamonly') return isConsumer;
    if (product.access_type === 'public' || product.owner_id === currentUserId)
      return true;
  };

  const handleOpenModal = () => setModalOpen(true);
  const handleCloseModal = () => setModalOpen(false);

  return (
    <div className="min-h-screen bg-gray-50/30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="space-y-2">
              <h1 className="text-3xl lg:text-4xl font-bold text-gray-900 tracking-tight">
                {t('dataProductList.title')}
              </h1>
              <p className="text-gray-600 text-lg">
                {t('dataProductList.description')}
              </p>
            </div>

            <div className="flex-shrink-0 flex items-center gap-3">
              <button
                onClick={openSidebar}
                className="flex items-center gap-4 p-2 bg-transparent border-none cursor-pointer hover:bg-gray-50 rounded-sm transition-colors duration-200"
              >
                <div className="w-8 h-8 bg-primary-200 rounded-md flex items-center justify-center">
                  <Plus size={50} className="text-primary" strokeWidth={2.5} />
                </div>
                <span className="text-base font-medium text-primary-600">
                  {t('dataProductList.addNewDataProduct')}
                </span>
              </button>

              {canShowMergeButton && !isMergeMode && (
                <button
                  onClick={toggleMergeMode}
                  className="inline-flex items-center gap-2 px-4 py-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg transition-all duration-200 text-sm font-medium border border-gray-200 hover:border-gray-300"
                  title={t('dataProductList.mergeProductsTitle')}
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
                    {t('dataProductList.mergeButton')}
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
                  {t('dataProductList.filterByTagsLabel')}
                </label>
              </div>
              <MultiSelect
                value={selectedTags}
                onValueChange={(newTags) => setSelectedTags(newTags)}
                placeholder={t('dataProductList.searchByTagPlaceholder')}
                className="w-full"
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
                  {t('dataProductList.accessTypeLabel')}
                </label>
              </div>
              <Select
                className="w-full"
                value={filter}
                onValueChange={setFilter}
                placeholder={t('dataProductList.selectAccessTypePlaceholder')}
              >
                <SelectItem value="All">{t('dataProductList.all')}</SelectItem>
                <SelectItem value="Public">
                  {t('dataProductList.public')}
                </SelectItem>
                <SelectItem value="Team Only">
                  {t('dataProductList.teamOnly')}
                </SelectItem>
                <SelectItem value="Private">
                  {t('dataProductList.private')}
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
                  {t('dataProductList.mergeModeActive')}
                </h3>
                <p className="text-sm text-amber-700">
                  {t('dataProductList.selectProductsToMerge', {
                    count:
                      selectedProducts.length >= 2
                        ? selectedProducts.length
                        : 2,
                  })}
                </p>
              </div>
              <div className="flex gap-3">
                <Button
                  onClick={toggleMergeMode}
                  className="bg-gray-500 hover:bg-gray-600 border-0 text-white font-medium px-4 py-2 rounded-lg transition-colors text-sm"
                >
                  {t('dataProductList.cancelButton')}
                </Button>
                <Button
                  onClick={handleOpenModal}
                  className="bg-amber-600 hover:bg-amber-700 text-white border-0 font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                  disabled={selectedProducts.length < 2}
                >
                  {t('dataProductList.mergeSelectedButton', {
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
                  setActiveTab('1');
                  setCurrentPage(1);
                }}
              >
                <span className="flex items-center gap-2">
                  {t('dataProductList.all')}
                  <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                    {sortedProducts.length}
                  </span>
                </span>
              </Tab>
              <Tab
                value="2"
                className="px-6 py-4 text-sm font-medium transition-colors hover:text-primary data-[selected]:text-primary data-[selected]:border-primary"
                onClick={() => {
                  setActiveTab('2');
                  setCurrentPage(1);
                }}
              >
                <span className="flex items-center gap-2">
                  {t('dataProductList.createdByMe')}
                  <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                    {
                      sortedProducts.filter(
                        (p) => currentUser?.id === p.owner_id
                      ).length
                    }
                  </span>
                </span>
              </Tab>
              <Tab
                value="3"
                className="px-6 py-4 text-sm font-medium transition-colors hover:text-primary data-[selected]:text-primary data-[selected]:border-primary"
                onClick={() => {
                  setActiveTab('3');
                  setCurrentPage(1);
                }}
              >
                <span className="flex items-center gap-2">
                  {t('dataProductList.createdByTeam')}
                  <span className="bg-gray-100 text-gray-600 px-2 py-1 rounded-full text-xs font-semibold">
                    {
                      sortedProducts.filter((p) =>
                        currentTeams.includes(p.team_id)
                      ).length
                    }
                  </span>
                </span>
              </Tab>
            </TabList>
          </TabGroup>
        </div>

        {searchQuery && (
          <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-xl">
            <p className="text-blue-800">
              <span className="font-semibold">
                {tabFilteredProducts.length}
              </span>{' '}
              {t('dataProductList.resultsFoundFor')}{' '}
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
                    const canEdit = canEditProduct(product);
                    const canView = canViewProduct(product);
                    return (
                      <div key={product.id} className="group">
                        <Link href={`/data-products/${product.id}`}>
                          <div className="transform transition-all duration-200 hover:scale-[1.02] hover:shadow-lg">
                            <ProductCard
                              title={product.name}
                              organization={product.organization || 'Unknown'}
                              noConsumer={product.consumers || '0'}
                              update={product.last_update || 'Unknown'}
                              team={product.team || 'Unknown'}
                              calloutTitle={product.name}
                              edit={
                                canEdit
                                  ? () => openEditSidebar(product)
                                  : undefined
                              }
                              productId={product.id}
                              disabled={!canView}
                              selectable={
                                isMergeMode &&
                                (hasRole(`${product.id}_owner`) ||
                                  hasRole(`${product.id}_editor`) ||
                                  hasRole(`${product.id}_consumer`))
                              }
                              {...(isMergeMode &&
                                (hasRole(`${product.id}_owner`) ||
                                  hasRole(`${product.id}_editor`) ||
                                  hasRole(`${product.id}_consumer`)) && {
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
                {t('dataProductList.noDataProductsFound')}
              </h3>
              <p className="text-gray-600 mb-6 max-w-md mx-auto">
                {searchQuery
                  ? t('dataProductList.noSearchResults', { searchQuery })
                  : t('dataProductList.getStartedCreating')}
              </p>
              {!searchQuery && (
                <button
                  onClick={openSidebar}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white font-semibold rounded-xl hover:bg-primary/90 transition-colors"
                >
                  <Plus size={16} />
                  {t('dataProductList.createDataProductButton')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <AddDataProduct
        isOpen={isSidebarOpen}
        onClose={closeSidebar}
        pipelineList={pipelineList}
      />

      <EditDataProduct
        formDataInput={editFormData}
        isOpen={isEditSidebarOpen}
        onClose={closeEditSidebar}
      />

      <MergeDataProduct
        selectedProducts={selectedProducts}
        isMergeButtonDisabled={selectedProducts.length < 2}
        handleOpenModal={handleOpenModal}
        isModalOpen={isModalOpen}
        handleCloseModal={handleCloseModal}
      />
    </div>
  );
}
