import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useListDataProductsQuery } from '../data-product';
import ProductCard from '../components/ProductCard';
import { Button, Tab, TabGroup, TabList } from '@tremor/react';
import AddDataProduct from './add';
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import Link from 'next/link';
import { usePermission } from '../../../common/hooks/use-permission';
import EditDataProduct from './edit';

export default function DataProductList() {
<<<<<<< HEAD
  const { hasPermission } = usePermission();
  const { data: DataProduct, isLoading, isError } = useListDataProductsQuery();
  const { data: pipelineList } = useGetAllPipelinesQuery('');
=======
  const { data: dataproduct, isLoading, isError } = useListDataProductsQuery();
>>>>>>> 55e8e4a (fix conflict)
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter] = useState('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isEditSidebarOpen, setEditSidebarOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({});
  // const itemsPerPage = 6;
  // const { data } = useGetAllPipelinesQuery(searchInput);
  // const listPIP = data?.data.map((pip) => pip.name);
  const itemsPerPage = 6;
  const { t } = useTranslation();

  if (isLoading) return <p>Loading...</p>;
  if (isError) return <p>Error loading data.</p>;

<<<<<<< HEAD
  const products = DataProduct.resources || []; // Ensure products is an array
=======
  const products = dataproduct || []; // Ensure products is an array
>>>>>>> 55e8e4a (fix conflict)
  const filteredProducts = products
    .filter((product: any) =>
      product.name.toLowerCase().includes(searchInput.toLowerCase())
    )
    .filter((product: any) =>
      filter === 'All' ? true : product.team === filter
    );

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage);
  const currentItems = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const handlePageChange = (pageNumber: number) => {
    setCurrentPage(pageNumber);
  };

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

  return (
    <div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('menu.dataProducts')}</h2>
          <p className="mt-2 text-gray-600">{t('menu.dataProducts')}</p>
        </div>
        <Button className="bg-primary border-0" onClick={openSidebar}>
          {t('addDataProduct.title')}
        </Button>
      </nav>
      <TabGroup defaultIndex={0}>
        <TabList variant="line">
          <Tab value="1">{t('menu.All')}</Tab>
          <Tab value="2">{t('menu.CreatedByMe')}</Tab>
          <Tab value="3">{t('menu.CreatedByTeam')}</Tab>
        </TabList>
      </TabGroup>
      <div className="mt-4 flex items-center justify-between gap-4">
        <input
          type="text"
          placeholder="Search"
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
          <option value="Restricted">{t('menu.Restricted')}</option>
          <option value="Private">{t('menu.Private')}</option>
        </select>
      </div>
      <ul role="list" className="flex list-none flex-wrap -mx-2 mt-2">
        {currentItems.map((product: any) => (
          <li key={product.id} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
            <Link
              href={`/data-products/${product.id}`}
              className="relative z-10"
            >
              <ProductCard
                title={product.name}
                country={product.metadata?.country || 'Unknown'}
                noConsumer={product.consumers || '0'}
                update={product.last_update || 'Unknown'}
                team={product.team || 'Unknown'}
                calloutTitle={product.name}
                edit={
                  hasPermission('data-product:update')
                    ? () => openEditSidebar(product)
                    : undefined
                }
                productId={product.id}
              />
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex justify-center items-center mt-4">
        <button
          onClick={() => handlePageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="px-3 py-1 mx-1 border border-gray-300 rounded-md"
        >
          {t('addDataProduct.previousButton')}
        </button>
        {[...Array(totalPages)].map((_, index) => (
          <button
            key={index}
            onClick={() => handlePageChange(index + 1)}
            className={`px-3 py-1 mx-1 border ${
              currentPage === index + 1
                ? 'bg-blue-500 text-white rounded-md'
                : 'text-blue-500'
            }`}
          >
            {index + 1}
          </button>
        ))}
        <button
          onClick={() => handlePageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="px-3 py-1 mx-1 border border-gray-300 rounded-md"
        >
          {t('addDataProduct.nextButton')}
        </button>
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
