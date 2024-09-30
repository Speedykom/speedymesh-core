import React from 'react';
import { Card, Callout, Badge } from '@tremor/react';
import { UserGroupIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';

interface ContractCardProps {
  title: string;
  owner: string;
  status: string;
  noConsumer: number;
  description: string;
  validation: string;
}

export default function ContractCard({
  title,
  owner,
  status,
  noConsumer,
  description,
  validation,
}: ContractCardProps) {
  return (
    <Card className="p-6 border border-gray-200 rounded-lg shadow-sm bg-white">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-semibold text-black">{title}</h2>
      </div>

      <div className="flex items-center text-gray-600 mb-2">
        <UserGroupIcon className="w-5 h-5 mr-2 text-gray-400" />
        <span>{owner}</span>
      </div>

      <div className="flex items-center text-gray-600 mb-4">
        <Badge
          color={status === 'Passed' ? 'green' : 'red'}
          {...(status === 'Passed' && { icon: ShieldCheckIcon })}
        >
          {status}
        </Badge>
      </div>

      <div className="flex items-center text-gray-600 mb-4">
        <Badge
          color={validation === 'Valid' ? 'green' : 'red'}
          {...(status === 'Valid' && { icon: ShieldCheckIcon })}
        >
          {status}
        </Badge>
      </div>

      <div className="flex items-center text-gray-600 mb-4">
        <UserGroupIcon className="w-5 h-5 mr-2 text-blue-500" />
        <span className="font-medium text-blue-500">
          {noConsumer} consumers
        </span>
      </div>

      <Callout
        title={description}
        color="blue"
        className="bg-blue-50 border-l-4 border-blue-400 text-black-700 p-4 rounded"
      />
    </Card>
  );
}
