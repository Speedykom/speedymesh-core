/* eslint-disable @typescript-eslint/no-unused-vars */
import { GoAlert, GoVersions } from 'react-icons/go';
import { IoMdTime } from 'react-icons/io';
import React, { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import { Card, Callout, Button, Badge } from '@tremor/react';
import {
  UserGroupIcon,
  TrashIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import { Dialog, Transition } from '@headlessui/react';
import { useDeleteDataContractMutation } from '../data-contract';
import { Description, TeamMember } from '../interface';
import { IoDocumentOutline, IoShieldCheckmarkOutline } from 'react-icons/io5';
import { HiUsers } from 'react-icons/hi';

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
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deleteDataContract] = useDeleteDataContractMutation();
  const router = useRouter();
  const owner = team.find((member: TeamMember) => member.role === 'owner');

  const triggerDeleteConfirmation = (
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation(); // Prevent navigation when deleting
    setShowDeleteConfirmation(true); // Only show the confirmation dialog
  };

  const handleDelete = async () => {
    await deleteDataContract(id).unwrap();
    setShowDeleteConfirmation(false); // Close the confirmation dialog
    // Optionally, navigate away or refresh the list
  };

  const navigateToDetails = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation(); // Prevent higher-level elements from catching the event
    router.push(`/data-contracts/${id}`);
  };

  return (
    <Card className="w-full h-full p-6 border border-gray-200 rounded-lg shadow-sm bg-white relative flex flex-col">
      <div onClick={navigateToDetails} className="cursor-pointer">
        <div className="flex justify-between items-center ">
          <h2 className="text-2xl font-medium pr-10">{title}</h2>

          <button
            onClick={triggerDeleteConfirmation}
            className="absolute top-6 right-6 focus:outline-none"
          >
            <TrashIcon className="h-6 w-6 text-red-500 cursor-pointer" />
          </button>
        </div>
        <h2 className="text-sm text-gray-500">{owner?.username}</h2>
        <div className="space-y-1 py-3">
          <div
            className={`flex text-xs flex-row gap-x-1 items-center w-full rounded-md shadow-sm py-2 px-1 font-medium ${
              status === 'draft'
                ? 'bg-gray-100 text-gray-600'
                : 'bg-[#d7fff6] text-[#0F766E]'
            }`}
          >
            {status === 'draft' ? (
              <IoDocumentOutline size={20} />
            ) : (
              <IoShieldCheckmarkOutline size={20} />
            )}
            {status}
          </div>
          <div
            className={`flex flex-row text-xs gap-x-1 items-center w-full rounded-md shadow-sm py-2 px-1 font-medium bg-[#C5DAFD] text-[#00764B]`}
          >
            <HiUsers size={20} />
            No Consumers
          </div>
          <div className="flex items-center text-gray-600 text-xs bg-amber-50 px-3 py-2 rounded-md border border-amber-200">
            <GoAlert className="w-5 h-5 mr-2 text-amber-500" />
            <span className="text-amber-700">{description.purpose}</span>
          </div>
          <div className="flex items-center text-gray-600 p-1">
            <GoVersions className="w-5 h-5 mr-2 text-gray-400" />
            <span className="text-xs">{version}</span>
          </div>
        </div>
      </div>
      <Transition show={showDeleteConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-10 overflow-y-auto"
          onClose={setShowDeleteConfirmation}
        >
          <div className="min-h-screen px-4 text-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Dialog.Overlay className="fixed inset-0 bg-black opacity-30" />
            </Transition.Child>

            <span
              className="inline-block h-screen align-middle"
              aria-hidden="true"
            >
              &#8203;
            </span>
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <div className="inline-block w-full max-w-md p-6 my-8 overflow-hidden text-left align-middle transition-all transform bg-white shadow-xl rounded-2xl">
                <Dialog.Title
                  as="h3"
                  className="text-lg font-medium leading-6 text-gray-900"
                >
                  Confirm Deletion
                </Dialog.Title>
                <div className="mt-2">
                  <p className="text-sm text-gray-500">
                    Are you sure you want to delete this contract? This action
                    cannot be undone.
                  </p>
                </div>
                <div className="space-x-2 p-2">
                  <Button
                    className="bg-primary border-0 mt-4"
                    onClick={handleDelete}
                  >
                    Delete
                  </Button>
                  <Button
                    className="bg-gray-200 text-primary hover:text-white border-0 mt-4"
                    onClick={() => setShowDeleteConfirmation(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </Card>
  );
}
