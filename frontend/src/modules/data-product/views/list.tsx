import React, { useState } from 'react';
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
  TextInput,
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
import { PaginatedResponse, PipelineData } from '@/modules/pipeline/interface';
import { RiSearchLine } from 'react-icons/ri';
import { MdAddBox } from 'react-icons/md';
import { selectCurrentUser, selectCurrentUserId } from '@/modules/auth/auth';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
import { useGetTagsQuery } from '../data-product';
type Tag = {
  id: string;
  name: string;
};
export default function DataProductList() {
  const currentUserId = useSelector(selectCurrentUserId);
  const { data: currentTeam } = useGetCurrentUserTeamsQuery();
  const currentTeams = currentTeam?.teams.map((team) => team.id) || [];
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(1);
  //  pageSize = -1 means to get all the data
  const { data: pipelineList }: { data?: PaginatedResponse<PipelineData> } =
    useGetAllPipelinesQuery({
      page: 1,
      pageSize: '-1',
    });
  const [searchInput, setSearchInput] = useState('');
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
  const tags: Tag[] = data && Array.isArray(data.tags) ? data.tags : [];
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
  if (isLoading || rolesLoading) return <p>Loading...</p>;
  if (isError || rolesError) return <p>Error loading data.</p>;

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
  const filteredProducts = sortedProducts
    .filter((product) =>
      product.name.toLowerCase().includes(searchInput.toLowerCase())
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
    <div className="px-4 py-6">
      <div className="mb-4 w-full flex flex-col sm:flex-row sm:items-center sm:space-x-4">
        <div className="w-full sm:max-w-md sm:mb-0 mb-4">
          <TextInput
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            icon={RiSearchLine}
            className="w-full"
            placeholder={t('dataProduct.searchPlaceholder')}
          />
        </div>
        <MultiSelect
          value={selectedTags}
          onValueChange={(newTags) => setSelectedTags(newTags)}
          placeholder={t('searchByTag')}
          className="w-full sm:w-64"
        >
          {tags.map((tag: Tag) => (
            <MultiSelectItem key={tag.id} value={tag.id}>
              {tag.name}
            </MultiSelectItem>
          ))}
        </MultiSelect>
      </div>
      <nav className="mb-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-3xl">{t('dataProduct.title')}</h2>
        <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
          <div
            onClick={openSidebar}
            className="flex items-center gap-2 cursor-pointer w-full sm:w-auto"
          >
            <MdAddBox size={40} color="00764B" className="flex-shrink-0" />
            <Button className="w-4/5 sm:w-auto">
              {t('addDataProduct.title')}
            </Button>
          </div>
          <Select
            className="w-full sm:w-48"
            value={filter}
            onValueChange={setFilter}
            placeholder="Select..."
          >
            <SelectItem value="All">{t('menu.All')}</SelectItem>
            <SelectItem value="Public">{t('menu.Public')}</SelectItem>
            <SelectItem value="Team Only">{t('menu.teamOnly')}</SelectItem>
            <SelectItem value="Private">{t('menu.Private')}</SelectItem>
          </Select>
        </div>
      </nav>
      {canShowMergeButton && (
        <div className="flex gap-4 mb-4">
          <Button
            onClick={toggleMergeMode}
            className="bg-primary border-0 mt-4"
          >
            {isMergeMode
              ? t('dataProductMerge.cancel')
              : t('dataProductMerge.start')}
          </Button>
          {isMergeMode && (
            <Button
              onClick={handleOpenModal}
              className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
              disabled={selectedProducts.length < 2}
            >
              {t('dataProductMerge.begin')}
            </Button>
          )}
        </div>
      )}
      <TabGroup defaultIndex={0}>
        <TabList variant="line" className="flex flex-wrap gap-2">
          <Tab
            value="1"
            className="min-w-[100px] text-center"
            onClick={() => {
              setActiveTab('1');
              setCurrentPage(1);
            }}
          >
            {t('menu.All')}
          </Tab>
          <Tab
            value="2"
            className="min-w-[100px] text-center"
            onClick={() => {
              setActiveTab('2');
              setCurrentPage(1);
            }}
          >
            {t('menu.CreatedByMe')}
          </Tab>
          <Tab
            value="3"
            className="min-w-[100px] text-center"
            onClick={() => {
              setActiveTab('3');
              setCurrentPage(1);
            }}
          >
            {t('menu.CreatedByTeam')}
          </Tab>
        </TabList>
      </TabGroup>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
        {currentItems.map((product: any) => {
          const canEdit = canEditProduct(product);
          const canView = canViewProduct(product);

          return (
            <li key={product.id}>
              <Link href={`/data-products/${product.id}`}>
                <ProductCard
                  title={product.name}
                  organization={product.organization || 'Unknown'}
                  noConsumer={product.consumers || '0'}
                  update={product.last_update || 'Unknown'}
                  team={product.team || 'Unknown'}
                  calloutTitle={product.name}
                  edit={canEdit ? () => openEditSidebar(product) : undefined}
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
                      onSelect: () => toggleProductSelection(product),
                    })}
                />
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-center mt-8">
        <PaginatedDataContracts
          page={DataProduct?.page}
          totalPages={DataProduct?.total_pages}
          setCurrentPageIndex={setCurrentPageIndex}
        />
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
