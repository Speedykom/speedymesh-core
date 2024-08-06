import React from 'react';
import { Card, Callout } from '@tremor/react';
import { RiErrorWarningFill } from '@remixicon/react';

interface ProductCardProps {
  title: string;
  description: string;
}

export default function ProductCard({
  title,
  description,
}: ProductCardProps) {
  return (
    <Card className="p-4 border rounded shadow-md bg-white dark:bg-gray-800">
      <h2 className="text-xl font-semibold mb-2">{title}</h2>
      <Callout
        title="Alert"
        icon={RiErrorWarningFill}
        className="mb-4"
      >
        {description}
      </Callout>
    </Card>
  );
}
