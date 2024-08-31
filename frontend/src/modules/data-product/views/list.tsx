import React, { useState } from 'react';
import ProductCard from '../components/ProductCard';
import { Tab, TabGroup, TabList } from '@tremor/react';
import AddDataProduct from './add';
import Link from 'next/link';

const products = [
  {
    title: 'Data Product 1',
    country: 'USA',
    noConsumer: '1500',
    update: '2024-08-12',
    access: 'Public',
    badgeText: 'New',
  },
  {
    title: 'Data Product 2',
    country: 'Canada',
    noConsumer: '1200',
    update: '2024-07-30',
    access: 'Restricted',
    badgeText: 'Updated',
  },
  {
    title: 'Data Product 3',
    country: 'Germany',
    noConsumer: '1800',
    update: '2024-08-01',
    access: 'Private',
    badgeText: 'Trending',
  },
];

export default function DataProductList() {
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter] = useState('All'); // Added filter state
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const itemsPerPage = 6;

  const filteredProducts = products
    .filter((product) =>
      product.title.toLowerCase().includes(searchInput.toLowerCase())
    )
    .filter((product) => (filter === 'All' ? true : product.access === filter));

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

  return (
    <div>
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">Data Products</h2>
          <p className="mt-2 text-gray-600">data products</p>
        </div>
        <button
          className="bg-blue-500 text-white px-4 py-2 rounded-md"
          onClick={openSidebar}
        >
          Add Data Product
        </button>
      </nav>
      <TabGroup defaultIndex={0}>
        <TabList variant="line">
          <Tab value="1">All</Tab>
          <Tab value="2">Created by Me</Tab>
          <Tab value="3">Created by Team</Tab>
        </TabList>
      </TabGroup>
      <div className="mt-4 flex items-center justify-between gap-4">
        {' '}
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
          <option value="All">All</option>
          <option value="Public">Public</option>
          <option value="Restricted">Restricted</option>
          <option value="Private">Private</option>
        </select>
      </div>
      <ul role="list" className="flex list-none flex-wrap -mx-2 mt-2">
        {currentItems.map((product, index) => (
          <li key={index} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
            <Link href={'/data-products/1'}>
              <ProductCard
                title={product.title}
                country={product.country}
                noConsumer={product.noConsumer}
                update={product.update}
                access={product.access}
                badgeText={product.badgeText}
                calloutTitle={product.title}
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
          Previous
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
          Next
        </button>
      </div>
      <AddDataProduct isOpen={isSidebarOpen} onClose={closeSidebar} />
    </div>
  );
}
