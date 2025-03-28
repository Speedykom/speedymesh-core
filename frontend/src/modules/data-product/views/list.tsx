import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useListDataProductsQuery } from '../data-product';
import ProductCard from '../components/ProductCard';
import { Button, Tab, TabGroup, TabList } from '@tremor/react';
import AddDataProduct from './add';
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import Link from 'next/link';
import EditDataProduct from './edit';
import { useGetUserRolesQuery } from '@modules/user/user';
import PaginatedDataContracts from '@/modules/data-contract/components/paginatedDC';
import { useSelector } from 'react-redux';
import { selectCurrentUser, selectCurrentUserId } from '@/modules/auth/auth';
import { useGetCurrentUserTeamsQuery } from '@/modules/user/user';
export default function DataProductList() {
  const currentUserId = useSelector(selectCurrentUserId);
  const { data: currentTeam } = useGetCurrentUserTeamsQuery();
  const currentTeams = currentTeam?.teams.map((team) => team.id) || [];
  const [currentPageIndex, setCurrentPageIndex] = useState<number>(1);
  const { data: pipelineList } = useGetAllPipelinesQuery('');
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter] = useState('All');
  const [activeTab, setActiveTab] = useState('1');
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isEditSidebarOpen, setEditSidebarOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  // const itemsPerPage = 6;
  // const { data } = useGetAllPipelinesQuery(searchInput);
  // const listPIP = data?.data.map((pip) => pip.name);
  const itemsPerPage = 6;
  const { t } = useTranslation();

  const currentUser = useSelector(selectCurrentUser);

  const {
    data: rolesData,
    isLoading: rolesLoading,
    isError: rolesError,
  } = useGetUserRolesQuery();
  const {
    data: DataProduct,
    isLoading,
    isError,
  } = useListDataProductsQuery({
    page: currentPageIndex,
    filter: filter,
    tab: activeTab,
  });
  if (isLoading) return <p>Loading...</p>;
  if (isError) return <p>Error loading data.</p>;
  if (rolesLoading) return <p>Loading roles...</p>;
  if (rolesError) return <p>Error loading roles.</p>;

  const sortedProducts = [...(DataProduct.resources || [])].sort(
    (a, b) =>
      new Date(b.creation_date).getTime() - new Date(a.creation_date).getTime()
  );

  const filteredProducts = sortedProducts
    .filter((product: any) =>
      product.name.toLowerCase().includes(searchInput.toLowerCase())
    )
    .filter((product: any) => {
      if (filter === 'All') return true; // Show all products
      if (filter === 'Public') return product.access_type === 'public';
      if (filter === 'Private') return product.access_type === 'private';
      if (filter === 'Team Only') return product.access_type === 'teamonly';
      return false;
    });

  const tabFilteredProducts = filteredProducts.filter((product: any) => {
    if (activeTab === '1') return true;
    if (activeTab === '2') {
      return currentUser ? product.owner_id === currentUser.id : false;
    }
    if (activeTab === '3') {
      return !currentTeams.includes(product.team_id);
    }
    return true;
  });

  const currentItems = tabFilteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const openSidebar = () => setSidebarOpen(true);
  const closeSidebar = () => setSidebarOpen(false);

  function openEditSidebar(data: any) {
    setEditSidebarOpen(true);
    setEditFormData(data);
  }

  const closeEditSidebar = () => {
    setEditSidebarOpen(false);
    setEditFormData({});
  };
  const hasRole = (role: string) => rolesData?.roles?.includes(role);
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
      return isEditor; // user acquires this role by applying for edit access
    }
    return false;
  };

  const canViewProduct = (product: any) => {
    const isOwner = hasRole(`${product.id}_owner`);
    const isConsumer = hasRole(`${product.id}_consumer`);

    if (product.access_type === 'private') {
      return isOwner;
    } else if (product.access_type === 'teamonly') {
      return isConsumer;
    } else if (
      product.access_type === 'public' ||
      product.owner_id === currentUserId
    ) {
      return true;
    }
  };
  return (
    <div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('dataProduct.title')}</h2>
          <p className="mt-2 text-gray-600">
            {t('dataProduct.titleDescription')}
          </p>
        </div>
        <Button className="bg-primary border-0" onClick={openSidebar}>
          {t('addDataProduct.title')}
        </Button>
      </nav>
      <TabGroup defaultIndex={0}>
        <TabList variant="line">
          <Tab
            value="1"
            onClick={() => {
              setActiveTab('1');
              setCurrentPage(1);
            }}
          >
            {t('menu.All')}
          </Tab>
          <Tab
            value="2"
            onClick={() => {
              setActiveTab('2');
              setCurrentPage(1);
            }}
          >
            {t('menu.CreatedByMe')}
          </Tab>
          <Tab
            value="3"
            onClick={() => {
              setActiveTab('3');
              setCurrentPage(1);
            }}
          >
            {t('menu.CreatedByTeam')}
          </Tab>
        </TabList>
      </TabGroup>

      <div className="mt-4 flex items-center justify-between gap-4">
        <input
          type="text"
          placeholder={t('dataProduct.searchPlaceholder')}
          className="border border-gray-300 rounded-md p-2"
          style={{ width: '360px', height: '36px' }}
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className="border border-gray-300 rounded-md p-2"
          style={{ width: '240px', height: '36px' }}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="All">{t('menu.All')}</option>
          <option value="Public">{t('menu.Public')}</option>
          <option value="Team Only">{t('menu.teamOnly')}</option>
          <option value="Private">{t('menu.Private')}</option>
        </select>
      </div>
      <ul role="list" className="flex list-none flex-wrap -mx-2 mt-2">
        {currentItems.map((product: any) => {
          const canEdit = canEditProduct(product);
          const canView = canViewProduct(product);

          return (
            <li key={product.id} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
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
                />
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-center">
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
    </div>
  );
}
