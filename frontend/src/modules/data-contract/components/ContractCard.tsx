/* eslint-disable @typescript-eslint/no-unused-vars */
import { GoVersions } from 'react-icons/go';
import React from 'react';
import { useRouter } from 'next/router';
import { Card, Callout, Badge } from '@tremor/react';
import { UserGroupIcon } from '@heroicons/react/24/outline';
import { Description, TeamMember } from '../interface';

interface ContractCardProps {
  id: string;
  title: string;
  version: string;
  description: Description;
  status: string;
  team: TeamMember[];
}

export default function ContractCard({
  id,
  title,
  version,
  description,
  status,
  team,
}: ContractCardProps) {
  const router = useRouter();
  const owner = team.find((member: TeamMember) => member.role === 'owner');

  const navigateToDetails = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation(); // Prevent higher-level elements from catching the event
    router.push(`/data-contracts/${id}`);
  };

  return (
    <Card className="w-full h-full p-6 border border-gray-200 rounded-lg shadow-sm bg-white relative flex flex-col">
      <div onClick={navigateToDetails} className="cursor-pointer">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold pr-10">{title}</h2>
        </div>

        <div className="flex items-center text-gray-600 mb-2">
          <UserGroupIcon className="w-5 h-5 mr-2 text-gray-400" />
          <span>{owner?.username}</span>
        </div>

        <div className="flex items-center text-gray-600 mb-2">
          <Badge
            color={
              status === 'active'
                ? 'green'
                : status === 'draft'
                  ? 'blue'
                  : 'gray'
            }
          >
            {status}
          </Badge>
        </div>

        <div className="flex items-center text-gray-600 mb-2">
          <UserGroupIcon className="w-5 h-5 mr-2 text-blue-500" />
          <span className="font-medium text-blue-500"> No consumers</span>
        </div>
      </div>

      <div className="flex items-center text-gray-600 mb-2">
        <GoVersions className="w-5 h-5 mr-2 text-gray-400" />
        <span>{version}</span>
      </div>

      <Callout
        title={description.purpose}
        color="blue"
        className="bg-blue-50 border-l-4 border-blue-400 text-black-700 p-4 rounded"
      />
    </Card>
  );
}
