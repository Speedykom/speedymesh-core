import React from 'react';
import { Card, Callout } from '@tremor/react';
import { UserGroupIcon } from '@heroicons/react/24/outline';
import { GoVersions } from 'react-icons/go';
import { IoMdTime } from 'react-icons/io';

interface ContractCardProps {
  title: string;
  owner: string;
  description: string;
  version: string;
  last_update: string;
}

export default function ContractCard({
  title,
  owner,
  description,
  version,
  last_update,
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

      <div className="flex items-center text-gray-600 mb-2">
        <GoVersions className="w-5 h-5 mr-2 text-gray-400" />
        <span>{version}</span>
      </div>

      <div className="flex items-center text-gray-600 mb-2">
        <IoMdTime className="w-5 h-5 mr-2 text-gray-400" />
        <span>{last_update}</span>
      </div>

      <Callout
        title={description}
        color="blue"
        className="bg-blue-50 border-l-4 border-blue-400 text-black-700 p-4 rounded"
      />
    </Card>
  );
}
