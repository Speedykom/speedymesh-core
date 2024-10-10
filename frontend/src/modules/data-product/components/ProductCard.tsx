import { Card, Callout } from '@tremor/react';
import {
  UserGroupIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';

interface ProductCardProps {
  title: string;
  country: string;
  noConsumer: string;
  update: string;
  team: string;
  calloutTitle: string;
  productId: string;
}

export default function ProductCard({
  title,
  country,
  noConsumer,
  update,
  team,
  calloutTitle,
}: ProductCardProps) {
  return (
    <Card className="p-4 border border-gray-300 rounded shadow-md bg-white">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xl font-semibold text-black">{title}</h2>
      </div>
      <h3 className="mt-2 text-gray-600">Country: {country}</h3>
      <h3 className="mt-2 text-gray-600">No of Consumers: {noConsumer}</h3>
      <h3 className="mt-2 text-gray-600">Update: {update}</h3>
      <h3 className="mt-2 text-gray-600 mb-4 flex items-center">
        <UserGroupIcon className="w-4 h-4 mr-1" />
        Team: {team}
      </h3>
      <div className="w-full mb-4">
        <Callout
          icon={ExclamationTriangleIcon}
          title={calloutTitle}
          color="red"
          className="w-full"
        />
        <div className="flex flex-row space-x-1 mx-3 justify-center !mt-3 !mb-0"></div>
      </div>
    </Card>
  );
}
