import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { useGetDataContractQuery } from '../../modules/data-contract/data-contract';
import { useGetDataProductQuery } from '../../modules/data-product/data-product';
import Layout from '@/common/components/Dashboard/Layout';
import { Tab, TabGroup, TabList, TabPanels, TabPanel } from '@tremor/react';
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
  } = useGetDataProductQuery(dataProductId as string, {
    skip: !dataProductId,
  });

  // Handle loading state
  if (isLoading || isProductLoading) {
    return (
      <Layout>
        <div>{t('loading')}</div>
      </Layout>
    );
  }

  // Handle error state
  if (error || productError) {
    return (
      <Layout>
        <div>{t('errorLoadingContractDetails')}</div>
      </Layout>
    );
  }

  // Handle case when the contract is not found
  if (!contract) {
    return (
      <Layout>
        <div>{t('contractNotFound')}</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mx-4">
        <h1 className="text-2xl font-bold mb-4">{contract.name}</h1>
        <div className="mb-6">
          <p className="text-lg">
            <strong>{t('owner')}:</strong> {contract.owner_name}
          </p>
          <p className="text-lg">
            <strong>{t('description')}:</strong> {contract.description}
          </p>

          {/* Fetch and display the data product details */}
          {dataProduct && (
            <div>
              <p className="text-lg">
                <strong>{t('Data Product Name')}:</strong> {dataProduct.name}
              </p>
              <p className="text-lg">
                <strong>{t('Data Product Description')}:</strong>{' '}
                {dataProduct.description}
              </p>
            </div>
          )}
        </div>

        {/* TabGroup with internal state management */}
        <TabGroup index={selectedTab} onIndexChange={setSelectedTab}>
          <TabList variant="line" className="mb-4">
            <Tab className="flex items-center">
              <HiOutlineDocumentText className="mr-2" />
              {t('General Information')}
            </Tab>
            <Tab className="flex items-center">
              <HiOutlineCog className="mr-2" />
              {t('Terms & Conditions')}
            </Tab>
            <Tab className="flex items-center">
              <HiOutlineCalendar className="mr-2" />
              {t('Schema')}
            </Tab>
            <Tab className="flex items-center">
              <HiOutlineUser className="mr-2" />
              {t('Service Level Objectives')}
            </Tab>
            <Tab className="flex items-center">
              <HiOutlineUser className="mr-2" />
              {t('Quality Attributes')}
            </Tab>
            <Tab className="flex items-center">
              <HiOutlineCalendar className="mr-2" />
              {t('Dates')}
            </Tab>
          </TabList>

          {/* TabPanels with specific content for each tab */}
          <TabPanels>
            {/* General Information Tab Panel */}
            <TabPanel>
              <div className="space-y-4">
                <p>
                  <strong>{t('Name')}:</strong> {contract.name}
                </p>
                <p>
                  <strong>{t('Description')}:</strong> {contract.description}
                </p>
                <p>
                  <strong>{t('Owner Name')}:</strong> {contract.owner_name}
                </p>
                {/* Render data product fields dynamically if present */}
                {dataProduct && (
                  <>
                    <p>
                      <strong>{t('Data Product Name')}:</strong>{' '}
                      {dataProduct.name}
                    </p>
                    <p>
                      <strong>{t('Data Product Description')}:</strong>{' '}
                      {dataProduct.description}
                    </p>
                  </>
                )}
                <p>
                  <strong>{t('Version')}:</strong> {contract.version}
                </p>
                <p>
                  <strong>{t('Consumers')}:</strong>{' '}
                  {contract.consumers.join(', ')}
                </p>
              </div>
            </TabPanel>

            {/* Terms & Conditions Tab Panel */}
            <TabPanel>
              <div className="space-y-4">
                <p>
                  <strong>{t('Terms & Conditions')}:</strong>{' '}
                  {contract.terms_conditions}
                </p>
              </div>
            </TabPanel>

            {/* Schema Tab Panel */}
            <TabPanel>
              <div className="space-y-4">
                <p>
                  <strong>{t('Schema Type')}:</strong> {contract.schema.type}
                </p>
                <pre className="bg-gray-100 p-4 rounded-lg">
                  {contract.schema.specification}
                </pre>
              </div>
            </TabPanel>

            {/* Service Level Objectives (SLOs) Tab Panel */}
            <TabPanel>
              <div className="space-y-4">
                <p>
                  <strong>{t('Availability')}:</strong>{' '}
                  {contract.service_level_objectives.availability}
                </p>
                <p>
                  <strong>{t('Retention')}:</strong>{' '}
                  {contract.service_level_objectives.retention}
                </p>
                <p>
                  <strong>{t('Latency')}:</strong>{' '}
                  {contract.service_level_objectives.latency}
                </p>
                <p>
                  <strong>{t('Freshness')}:</strong>{' '}
                  {contract.service_level_objectives.freshness}
                </p>
                <p>
                  <strong>{t('Frequency')}:</strong>{' '}
                  {contract.service_level_objectives.frequency}
                </p>
                <p>
                  <strong>{t('Backup')}:</strong>{' '}
                  {contract.service_level_objectives.backup}
                </p>
              </div>
            </TabPanel>

            {/* Quality Attributes Tab Panel */}
            <TabPanel>
              <div className="space-y-4">
                <p>
                  <strong>{t('Accuracy')}:</strong>{' '}
                  {contract.quality_attributes.accuracy}
                </p>
              </div>
            </TabPanel>

            {/* Dates Tab Panel */}
            <TabPanel>
              <div className="space-y-4">
                <p>
                  <strong>{t('Creation Date')}:</strong>{' '}
                  {new Date(contract.creation_date).toLocaleDateString()}
                </p>
                <p>
                  <strong>{t('Last Update')}:</strong>{' '}
                  {new Date(contract.last_update).toLocaleDateString()}
                </p>
              </div>
            </TabPanel>
          </TabPanels>
        </TabGroup>
      </div>
    </Layout>
  );
}
