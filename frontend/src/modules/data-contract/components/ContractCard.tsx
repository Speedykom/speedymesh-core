/* eslint-disable @typescript-eslint/no-unused-vars */
import { GoVersions } from 'react-icons/go';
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

interface ContractCardProps {
  id: string;
  title: string;
  owner: string;
  description: string;
  version: string;
  last_update: string;
  status: string;
  noConsumer: any;
  validation: string;
}

export default function ContractCard({
  id,
  title,
  owner,
  description,
  version,
  last_update,
  status,
  noConsumer,
  validation,
}: ContractCardProps) {
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deleteDataContract] = useDeleteDataContractMutation();
  const router = useRouter();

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
    <Card className="w-96 h-80 p-6 border border-gray-200 rounded-lg shadow-sm bg-white relative">
      <div onClick={navigateToDetails} className="cursor-pointer">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button
            onClick={triggerDeleteConfirmation}
            className="focus:outline-none"
          >
            <TrashIcon className="h-6 w-6 text-red-500 cursor-pointer" />
          </button>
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
          className="bg-blue-50 border-l-4 border-blue-400 p-4 rounded"
        />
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
                <div className="mt-4">
                  <Button
                    className="inline-flex justify-center px-4 py-2 text-sm font-medium text-red-900 bg-red-100 border border-transparent rounded-md hover:bg-red-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500"
                    onClick={handleDelete}
                  >
                    Delete
                  </Button>
                  <Button
                    className="ml-3 inline-flex justify-center px-4 py-2 text-sm font-medium text-blue-900 bg-blue-100 border border-transparent rounded-md hover:bg-blue-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500"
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
