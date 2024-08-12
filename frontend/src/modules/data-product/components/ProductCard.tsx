import React from 'react';
import { Card, Callout, Badge } from '@tremor/react';
import {
  UserGroupIcon,
  ExclamationTriangleIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';

interface ProductCardProps {
  title: string;
  country: string;
  noConsumer: string;
  update: string;
  access: string;
  badgeText: string;
  calloutTitle: string;
}

export default function ProductCard({
  title,
  country,
  noConsumer,
  update,
  access,
  badgeText,
  calloutTitle,
}: ProductCardProps) {
  return (
    <Card className="p-4 border border-gray-300 rounded shadow-md bg-white dark:bg-gray-800">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xl font-semibold text-black">{title}</h2>
        <Badge icon={CheckIcon} color="blue">
          {badgeText}
        </Badge>
      </div>
      <h3 className="mt-2 text-gray-600">Country: {country}</h3>
      <h3 className="mt-2 text-gray-600">No of Consumers: {noConsumer}</h3>
      <h3 className="mt-2 text-gray-600">Update: {update}</h3>
      <h3 className="mt-2 text-gray-600 mb-4 flex items-center">
        <UserGroupIcon className="w-4 h-4 mr-1" />
        Access: {access}
      </h3>
      <div className="w-full mb-4">
        <Callout
          icon={ExclamationTriangleIcon}
          title={calloutTitle}
          color="red"
          className="w-full"
        ></Callout>
      </div>
    </Card>
  );
}
