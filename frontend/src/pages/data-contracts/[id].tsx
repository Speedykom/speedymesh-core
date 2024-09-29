import React, { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import {
  useGetDataContractQuery,
  useDeleteDataContractMutation,
} from '../../modules/data-contract/data-contract';
import { useGetDataProductQuery } from '../../modules/data-product/data-product';
import Layout from '@/common/components/Dashboard/Layout';
import {
  Tab,
  TabGroup,
  TabList,
  TabPanels,
  TabPanel,
  Button,
} from '@tremor/react';
import {
  HiOutlineDocumentText,
  HiOutlineCog,
  HiOutlineCalendar,
  HiOutlineUser,
} from 'react-icons/hi';
import { useTranslation } from 'react-i18next';
import { TrashIcon } from '@heroicons/react/24/outline';
import { Dialog, Transition } from '@headlessui/react';
import yaml from 'js-yaml';

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState(0);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);

  // Only proceed if `id` is a string
  const contractId = Array.isArray(id) ? id[0] : id;

  const {
    data: contract,
    error,
    isLoading,
  } = useGetDataContractQuery(contractId || '', {
    skip: !contractId,
  });

  const dataProductId = contract?.data_product?.id;
  const {
    data: dataProduct,
    isLoading: isProductLoading,
    error: productError,
  } = useGetDataProductQuery(dataProductId || '', {
    skip: !dataProductId, // Skip the query if dataProductId is undefined
  });
  const [deleteDataContract] = useDeleteDataContractMutation();

  const handleDelete = async () => {
    if (contractId) {
      await deleteDataContract(contractId).unwrap();
      setShowDeleteConfirmation(false);
      router.push('/data-contracts'); // Navigate back to the contracts list
    }
  };

  // Convert contract data to YAML format
  const yamlRepresentation = contract ? yaml.dump(contract) : '';

  // Show confirmation modal
  const triggerDeleteConfirmation = () => setShowDeleteConfirmation(true);

  // Handle loading state
  if (isLoading || isProductLoading) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-gray-600">{t('loading')}</div>
        </div>
      </Layout>
    );
  }

  // Handle error state
  if (error || productError) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-red-600">
            {t('errorLoadingContractDetails')}
          </div>
        </div>
      </Layout>
    );
  }

  // Handle case when the contract is not found
  if (!contract) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-gray-600">{t('contractNotFound')}</div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="ml-0 px-4 py-6">
        {/* Header Section */}
        <div className="flex justify-between my-4">
          <h1 className="text-3xl font-bold text-gray-800">{contract.name}</h1>
          <div className="space-x-2 flex items-center">
            <Button variant="secondary" size="md" className="text-blue-600">
              {t('dataProductDetails.editButton')}
            </Button>
            <button
              onClick={triggerDeleteConfirmation}
              className="focus:outline-none"
            >
              <TrashIcon className="h-6 w-6 text-red-500 cursor-pointer" />
            </button>
          </div>
        </div>

        {/* Contract Info Section */}
        <div className="bg-white p-6 rounded-lg shadow max-w-6xl">
          <div className="mb-6 space-y-4">
            {/* Name Section */}
            <div>
              <p className="text-lg font-bold text-gray-800">{t('Name')}</p>
              <p className="text-gray-600">{contract.name}</p>
            </div>

            {/* Description Section */}
            <div>
              <p className="text-lg font-bold text-gray-800">
                {t('Description')}
              </p>
              <p className="text-gray-600">{contract.description}</p>
            </div>

            {/* Access Role Section */}
            {dataProduct && (
              <div>
                <p className="text-lg font-bold text-gray-800">
                  {t('Data Product Name')}
                </p>
                <p className="text-gray-600">{dataProduct.name}</p>
              </div>
            )}

            {/* Owner Section */}
            <div>
              <p className="text-lg font-bold text-gray-800">{t('Owner')}</p>
              <p className="text-gray-600">{contract.owner_name}</p>
            </div>
          </div>

          {/* TabGroup Section */}
          <TabGroup
            index={selectedTab}
            onIndexChange={setSelectedTab}
            className="mt-4"
          >
            <TabList variant="line" className="mb-4">
              <Tab className="flex items-center text-gray-700">
                <HiOutlineDocumentText className="mr-2" />
                {t('General Information')}
              </Tab>
              <Tab className="flex items-center text-gray-700">
                <HiOutlineCog className="mr-2" />
                {t('Terms & Conditions')}
              </Tab>
              <Tab className="flex items-center text-gray-700">
                <HiOutlineCalendar className="mr-2" />
                {t('Schema')}
              </Tab>
              <Tab className="flex items-center text-gray-700">
                <HiOutlineUser className="mr-2" />
                {t('Service Level Objectives')}
              </Tab>
              <Tab className="flex items-center text-gray-700">
                <HiOutlineUser className="mr-2" />
                {t('Quality Attributes')}
              </Tab>
              <Tab className="flex items-center text-gray-700">
                <HiOutlineCalendar className="mr-2" />
                {t('Dates')}
              </Tab>
              <Tab className="flex items-center text-gray-700">
                <HiOutlineDocumentText className="mr-2" />
                {t('YAML Representation')}{' '}
              </Tab>
            </TabList>

            <TabPanels>
              {/* General Information Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">{t('Name')}</p>
                  <p className="text-gray-600">{contract.name}</p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Description')}
                  </p>
                  <p className="text-gray-600">{contract.description}</p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Owner Name')}
                  </p>
                  <p className="text-gray-600">{contract.owner_name}</p>

                  {dataProduct && (
                    <>
                      <p className="text-lg font-bold text-gray-800">
                        {t('Data Product Name')}
                      </p>
                      <p className="text-gray-600">{dataProduct.name}</p>
                      <p className="text-lg font-bold text-gray-800">
                        {t('Data Product Description')}
                      </p>
                      <p className="text-gray-600">{dataProduct.description}</p>
                    </>
                  )}
                  <p className="text-lg font-bold text-gray-800">
                    {t('Version')}
                  </p>
                  <p className="text-gray-600">{contract.version}</p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Consumers')}
                  </p>
                  <p className="text-gray-600">
                    {contract.consumers.join(', ')}
                  </p>
                </div>
              </TabPanel>

              {/* Terms & Conditions Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('Terms & Conditions')}
                  </p>
                  <p className="text-gray-600">{contract.terms_conditions}</p>
                </div>
              </TabPanel>

              {/* Schema Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('Schema Type')}
                  </p>
                  <p className="text-gray-600">{contract.schema.type}</p>
                  <pre className="bg-gray-100 p-4 rounded-lg text-sm text-gray-700">
                    {contract.schema.specification}
                  </pre>
                </div>
              </TabPanel>

              {/* Service Level Objectives Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('Availability')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.availability}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Retention')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.retention}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Latency')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.latency}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Freshness')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.freshness}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Frequency')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.frequency}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Backup')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.backup}
                  </p>
                </div>
              </TabPanel>

              {/* Quality Attributes Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('Accuracy')}
                  </p>
                  <p className="text-gray-600">
                    {contract.quality_attributes.accuracy}
                  </p>
                </div>
              </TabPanel>

              {/* Dates Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('Creation Date')}
                  </p>
                  <p className="text-gray-600">
                    {new Date(contract.creation_date).toLocaleDateString()}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('Last Update')}
                  </p>
                  <p className="text-gray-600">
                    {new Date(contract.last_update).toLocaleDateString()}
                  </p>
                </div>
              </TabPanel>
              {/* YAML Representation Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('YAML Representation')}
                  </p>
                  <pre className="bg-gray-100 p-4 rounded-lg text-sm text-gray-700 overflow-x-auto">
                    {yamlRepresentation}
                  </pre>
                </div>
              </TabPanel>
            </TabPanels>
          </TabGroup>
        </div>

        {/* Delete Confirmation Modal */}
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
                    {t('Confirm Deletion')}
                  </Dialog.Title>
                  <div className="mt-2">
                    <p className="text-sm text-gray-500">
                      {t(
                        'Are you sure you want to delete this contract? This action cannot be undone.'
                      )}
                    </p>
                  </div>
                  <div className="mt-4">
                    <Button
                      className="inline-flex justify-center px-4 py-2 text-sm font-medium text-red-900 bg-red-100 border border-transparent rounded-md hover:bg-red-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500"
                      onClick={handleDelete}
                    >
                      {t('Delete')}
                    </Button>
                    <Button
                      className="ml-3 inline-flex justify-center px-4 py-2 text-sm font-medium text-blue-900 bg-blue-100 border border-transparent rounded-md hover:bg-blue-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500"
                      onClick={() => setShowDeleteConfirmation(false)}
                    >
                      {t('Cancel')}
                    </Button>
                  </div>
                </div>
              </Transition.Child>
            </div>
          </Dialog>
        </Transition>
      </div>
    </Layout>
  );
}
