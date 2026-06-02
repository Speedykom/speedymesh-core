import type React from 'react';
import { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import { Dialog, Transition } from '@headlessui/react';
import { useDeleteDataContractMutation } from '../data-contract';
import type { Description, TeamMember } from '../interface';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '@/modules/auth/auth';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import {
  FileText,
  ShieldCheck,
  Users,
  AlertCircle,
  GitBranch,
  Trash2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'react-toastify';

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
  const { t } = useTranslation();
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deleteDataContract] = useDeleteDataContractMutation();
  const router = useRouter();
  const owner = team.find((member: TeamMember) => member.role === 'owner');
  const currentUserId = useSelector(selectCurrentUserId);
  const isOwner = owner?.userID === currentUserId;

  const triggerDeleteConfirmation = (
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    setShowDeleteConfirmation(true);
  };

  const handleDelete = async () => {
    try {
      await deleteDataContract(id).unwrap();
      setShowDeleteConfirmation(false);
      toast.success(
        t('dataContract.deleteDataContract.deleteDataContractSuccess')
      );
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error(error);
      toast.error(t('dataContract.deleteDataContract.deleteDataContractError'));
    }
  };

  const navigateToDetails = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    router.push(`/data-contracts/${id}`);
  };

  const { data: dataProductsResponse } = useListDataProductsQuery({
    page: 1,
    filter: 'All',
    tab: '1',
  });

  // Todo: implementation should be done in the backend
  // Please use the field data-contract.consumers (still not implemented yes!) instead of iterating over all the data products
  const dataProducts = dataProductsResponse?.resources;
  const consumerCount = dataProducts
    ? dataProducts.filter(
        (product: any) =>
          product.output_ports &&
          product.output_ports.some(
            (port: { dataContractId: string }) => port.dataContractId === id
          )
      ).length
    : 0;

  return (
    <div
      className="relative flex h-full w-full flex-col rounded-lg border border-gray-200 bg-white p-6 shadow-sm transition-all duration-200 hover:shadow-md"
      data-testid="dc-card"
    >
      <div onClick={navigateToDetails} className="cursor-pointer">
        <div className="flex items-start justify-between">
          <h2
            className="truncate pr-10 text-2xl font-medium text-gray-800"
            title={title}
          >
            {title}
          </h2>
          {isOwner && (
            <button
              onClick={triggerDeleteConfirmation}
              className="absolute right-6 top-6 rounded-md p-1 text-red-500 outline-none transition-colors duration-200 hover:bg-red-50 hover:text-red-600 focus:ring-2 focus:ring-red-500 focus:ring-offset-2"
              aria-label="Delete contract"
              data-testid="dc-delete-button"
            >
              <Trash2 className="h-6 w-6" />
            </button>
          )}
        </div>
        <p className="text-sm text-gray-500">{owner?.username}</p>

        <div className="space-y-2 py-4">
          <div
            className={`flex w-full items-center justify-center gap-x-2 rounded-md px-3 py-2 text-xs font-medium ${
              status === 'draft'
                ? 'bg-gray-100 text-gray-600'
                : 'bg-primary-100 text-primary-700' // Primary variant for active status
            }`}
          >
            {status === 'draft' ? (
              <FileText className="h-4 w-4" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            <span>{status}</span>
          </div>

          <div className="flex w-full items-center justify-center gap-x-2 rounded-md bg-primary-50 py-2 text-xs font-medium text-primary-600">
            <Users className="h-4 w-4" />
            <span>
              {consumerCount > 0
                ? consumerCount > 1
                  ? t('contractCard.consumers')
                  : t('contractCard.consumer')
                : t('contractCard.noConsumers')}
            </span>
          </div>

          <div className="flex items-center rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            <AlertCircle className="mr-2 h-5 w-5 text-amber-500" />
            <span>{description.purpose}</span>
          </div>

          <div className="flex items-center p-1 text-xs text-gray-600">
            <GitBranch className="mr-2 h-5 w-5 text-gray-400" />
            <span>{version}</span>
          </div>
        </div>
      </div>

      <Transition show={showDeleteConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-50 overflow-y-auto"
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
              <div className="my-8 inline-block w-full max-w-md transform overflow-hidden rounded-2xl bg-white p-6 text-left align-middle shadow-xl transition-all">
                <Dialog.Title
                  as="h3"
                  className="text-lg font-medium leading-6 text-gray-900"
                >
                  {t('dataContract.deleteDataContract.confirmDel')}
                </Dialog.Title>
                <div className="mt-2">
                  <p className="text-sm text-gray-500">
                    {t('dataContract.deleteDataContract.textDel')}
                  </p>
                </div>

                <div className="mt-4 flex justify-end space-x-2">
                  <button
                    type="button"
                    className="inline-flex justify-center rounded-md border border-transparent bg-red-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors duration-200 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2"
                    onClick={handleDelete}
                    data-testid="dc-confirm-delete"
                  >
                    {t('dataContract.deleteDataContract.btnDel')}
                  </button>
                  <button
                    type="button"
                    className="inline-flex justify-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition-colors duration-200 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2"
                    onClick={() => setShowDeleteConfirmation(false)}
                    data-testid="dc-cancel-delete"
                  >
                    {t('dataContract.deleteDataContract.cancelBtn')}
                  </button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </div>
  );
}
