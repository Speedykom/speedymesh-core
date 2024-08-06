import React from 'react';
import ProductCard from '@/components/ProductCard';

export default function List() {
  return (
    <ul role="list" className="flex list-none flex-col gap-4">
      <li>
        <ProductCard
          title="Data Product 1"
          description = "not applicable"
        />
      </li>
      <li>
        <ProductCard
            title="Data Product 1"
            description = "not applicable"
        />
      </li>
    </ul>
  );
}
