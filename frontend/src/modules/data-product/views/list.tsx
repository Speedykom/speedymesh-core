import React, { useState } from 'react';
import ProductCard from '../components/ProductCard';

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

  const filteredProducts = products.filter((product) =>
    product.title.toLowerCase().includes(searchInput.toLowerCase())
  );

  return (
    <div>
      <nav className="mb-5">
        <div>
          <h2 className="text-3xl">Data Products</h2>
          <p className="mt-2 text-gray-600">data products</p>
        </div>
      </nav>
      <input
        type="text"
        placeholder="Search"
        className="w-full border border-gray-300 rounded-md p-2 mb-3"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />
      <ul role="list" className="flex list-none flex-wrap -mx-2">
        {filteredProducts.map((product, index) => (
          <li key={index} className="w-full sm:w-1/2 lg:w-1/3 px-2 mb-4">
            <ProductCard
              title={product.title}
              country={product.country}
              noConsumer={product.noConsumer}
              update={product.update}
              access={product.access}
              badgeText={product.badgeText}
              calloutTitle={product.title}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
