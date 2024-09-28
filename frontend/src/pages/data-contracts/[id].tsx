import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { useGetDataContractQuery } from '../../modules/data-contract/data-contract';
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

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState(0);

  const {
    data: contract,
    error,
    isLoading,
  } = useGetDataContractQuery(String(id));
  const dataProductId = contract?.data_product?.id;

  const {
    data: dataProduct,
    isLoading: isProductLoading,
    error: productError,
  } = useGetDataProductQuery(dataProductId as string, { skip: !dataProductId });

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
      <div className="container mx-auto px-4 py-6">
        {/* Header Section */}
        <div className="flex justify-between my-4">
          <h1 className="text-3xl font-bold text-gray-800">{contract.name}</h1>
          <div className="space-x-2">
            <Button variant="secondary" size="md" className="text-blue-600">
              {t('dataProductDetails.editButton')}
            </Button>
            <Button variant="secondary" size="md" className="text-red-600">
              {t('dataProductDetails.deleteButton')}
            </Button>
          </div>
        </div>

        {/* Contract Info Section */}
        <div className="bg-white p-6 rounded-lg shadow max-w-4xl mx-0">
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
            </TabPanels>
          </TabGroup>
        </div>
      </div>
    </Layout>
  );
}
