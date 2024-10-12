import React, { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import {
  useGetDataContractQuery,
  useDeleteDataContractMutation,
  useUpdateDataContractMutation,
} from '../../modules/data-contract/data-contract';
import { DataContract } from '../../modules/data-contract/data-contract';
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
import { EditDataContract } from '../../modules/data-contract/views/edit';
import { toast } from 'react-toastify';

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState(0);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [showYamlEditor, setShowYamlEditor] = useState(false);
  const [yamlContent, setYamlContent] = useState(''); // YAML content state for editing

  // Only proceed if `id` is a string
  const contractId = Array.isArray(id) ? id[0] : id;

  const {
    data: contract,
    error,
    isLoading,
    refetch,
  } = useGetDataContractQuery(contractId || '', {
    skip: !contractId,
  });

  const [deleteDataContract] = useDeleteDataContractMutation();
  const [updateDataContract] = useUpdateDataContractMutation(); // Hook to update contract

  const handleDelete = async () => {
    if (contractId) {
      await deleteDataContract(contractId).unwrap();
      setShowDeleteConfirmation(false);
      router.push('/data-contracts'); // Navigate back to the contracts list
    }
  };

  // Helper function to preserve protected fields
  const preserveRestrictedFields = (
    originalContract: DataContract, // Explicitly type the original contract
    updatedContract: Partial<DataContract> // Explicitly type the updated contract (using Partial for flexibility)
  ): Partial<DataContract> => {
    return {
      ...updatedContract,
      id: originalContract.id, // Preserve ID
      creation_date: originalContract.creation_date, // Preserve creation date
    };
  };

  // Convert contract data to YAML format
  const yamlRepresentation = contract ? yaml.dump(contract) : '';

  // Show confirmation modal
  const triggerDeleteConfirmation = () => setShowDeleteConfirmation(true);

  // Toggle the edit form
  const handleEditClick = () => {
    setShowEditForm(true);
  };

  const closeEditForm = () => {
    setShowEditForm(false);
  };

  // Toggle the YAML editor and set the initial YAML content
  const handleYamlEditClick = () => {
    if (!yamlContent) {
      setYamlContent(yaml.dump(contract)); // Load current contract data into the YAML editor
    }
    setShowYamlEditor(true);
  };

  // Handle YAML change
  const handleYamlChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setYamlContent(e.target.value);
  };

  // Save YAML with validation and field preservation
  const handleYamlSave = async () => {
    try {
      const updatedDataFromYaml = yaml.load(
        yamlContent
      ) as Partial<DataContract>;

      if (!contractId) {
        throw new Error('Contract ID is missing');
      }

      // Ensure that restricted fields are preserved
      if (contract) {
        const updatedContract = preserveRestrictedFields(
          contract,
          updatedDataFromYaml
        );
        await updateDataContract({
          id: contractId,
          body: updatedContract,
        }).unwrap();
      } else {
      }

      // Refetch the data after saving to ensure we get the latest contract details
      await refetch();

      setShowYamlEditor(false);
      toast.success(t('dataContract.yamlSaveSuccess'));
    } catch (e) {
      toast.error(t('dataContract.yamlInvalidError'));
    }
  };

  // Handle loading state
  if (isLoading) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-gray-600">
            {t('dataContract.loading')}
          </div>
        </div>
      </Layout>
    );
  }

  // Handle error state
  if (error) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-red-600">
            {t('dataContract.errorLoadingContractDetails')}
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
          <div className="text-xl text-gray-600">
            {t('dataContract.contractNotFound')}
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      {showEditForm ? (
        // Show the Edit form if `showEditForm` is true
        <EditDataContract
          panelState={showEditForm}
          closePanel={closeEditForm}
        />
      ) : showYamlEditor ? (
        <div className="yaml-editor">
          <textarea
            className="w-full h-96 bg-gray-100 p-4 rounded-lg text-sm text-gray-700 overflow-x-auto"
            value={yamlContent}
            onChange={handleYamlChange}
          />
          <div className="mt-4 space-x-2">
            <Button onClick={handleYamlSave}>Save YAML</Button>
            <Button onClick={() => setShowYamlEditor(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="ml-0 px-4 py-6">
          {/* Header Section */}
          <div className="flex justify-between my-4">
            <h1 className="text-3xl font-bold text-gray-800">
              {contract.name}
            </h1>
            <div className="space-x-2 flex items-center">
              <Button
                variant="secondary"
                size="md"
                className="text-blue-600"
                onClick={handleEditClick}
              >
                {t('dataContract.dataProductDetails.editButton')}
              </Button>
              <Button
                variant="secondary"
                size="md"
                className="text-blue-600"
                onClick={handleYamlEditClick}
              >
                Edit YAML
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
                <p className="text-lg font-bold text-gray-800">
                  {t('dataContract.createDataContract.dataContractNameLabel')}
                </p>
                <p className="text-gray-600">{contract.name}</p>
              </div>

              {/* Description Section */}
              <div>
                <p className="text-lg font-bold text-gray-800">
                  {t(
                    'dataContract.createDataContract.dataContractDescriptionLabel'
                  )}
                </p>
                <p className="text-gray-600">{contract.description}</p>
              </div>

              {/* Access Role Section */}
              {contract.data_product && (
                <div>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.createDataContract.dataProductOwnerLabel')}
                  </p>
                  <p className="text-gray-600">{contract.data_product.name}</p>
                </div>
              )}

              {/* Owner Section */}
              <div>
                <p className="text-lg font-bold text-gray-800">
                  {t('dataContract.createDataContract.dataContractOwnerLabel')}
                </p>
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
                  {t('dataContract.GeneralInformation')}
                </Tab>
                <Tab className="flex items-center text-gray-700">
                  <HiOutlineCog className="mr-2" />
                  {t('dataContract.TermsConditions')}
                </Tab>
                <Tab className="flex items-center text-gray-700">
                  <HiOutlineCalendar className="mr-2" />
                  {t('dataContract.Schema')}
                </Tab>
                <Tab className="flex items-center text-gray-700">
                  <HiOutlineUser className="mr-2" />
                  {t('dataContract.ServiceLevelObjectives')}
                </Tab>
                <Tab className="flex items-center text-gray-700">
                  <HiOutlineUser className="mr-2" />
                  {t('dataContract.QualityAttributes')}
                </Tab>
                <Tab className="flex items-center text-gray-700">
                  <HiOutlineCalendar className="mr-2" />
                  {t('dataContract.Dates')}
                </Tab>
                <Tab className="flex items-center text-gray-700">
                  <HiOutlineDocumentText className="mr-2" />
                  {t('dataContract.YAMLRepresentation')}
                </Tab>
              </TabList>

              <TabPanels>
                {/* General Information Tab */}
                <TabPanel>
                  <div className="space-y-4">
                    <p className="text-lg font-bold text-gray-800">
                      {t(
                        'dataContract.createDataContract.dataContractNameLabel'
                      )}
                    </p>
                    <p className="text-gray-600">{contract.name}</p>
                    <p className="text-lg font-bold text-gray-800">
                      {t(
                        'dataContract.createDataContract.dataContractDescriptionLabel'
                      )}
                    </p>
                    <p className="text-gray-600">{contract.description}</p>
                    <p className="text-lg font-bold text-gray-800">
                      {t(
                        'dataContract.createDataContract.dataContractOwnerLabel'
                      )}
                    </p>
                    <p className="text-gray-600">{contract.owner_name}</p>

                    {contract.data_product && (
                      <>
                        <p className="text-lg font-bold text-gray-800">
                          {t(
                            'dataContract.createDataContract.dataProductNameLabel'
                          )}
                        </p>
                        <p className="text-gray-600">
                          {contract.data_product.name}
                        </p>
                        <p className="text-lg font-bold text-gray-800">
                          {t(
                            'dataContract.createDataContract.dataProductDescriptionLabel'
                          )}
                        </p>
                        <p className="text-gray-600">
                          {contract.data_product.description}
                        </p>
                      </>
                    )}
<<<<<<< HEAD
                    <p className="text-lg font-bold text-gray-800">
                      {t(
                        'dataContract.createDataContract.dataContractVersionLabel'
                      )}
                    </p>
                    <p className="text-gray-600">{contract.version}</p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.consumers')}
                    </p>
                    <p className="text-gray-600">
                      {contract.consumers.join(', ')}
=======
                  </p>
                  <p className="text-gray-600">{contract.version}</p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.consumers')}
                  </p>
                  {/* <p className="text-gray-600">
                    {contract.consumers.join(', ')}
                  </p> */}
                </div>
              </TabPanel>

              {/* Terms & Conditions Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t(
                      'dataContract.createDataContract.dataContractTermsAndRulesLabel'
                    )}
                  </p>
                  <p className="text-gray-600">{contract.terms_conditions}</p>
                </div>
              </TabPanel>

              {/* Schema Tab */}
              <TabPanel>
                <div className="space-y-4">
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.SchemaType')}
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
                    {t('dataContract.serviceLevelObjectives.availability')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.availability}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.serviceLevelObjectives.retention')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.retention}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.serviceLevelObjectives.latency')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.latency}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.serviceLevelObjectives.freshness')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.freshness}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.serviceLevelObjectives.frequency')}
                  </p>
                  <p className="text-gray-600">
                    {contract.service_level_objectives.frequency}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.serviceLevelObjectives.backup')}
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
                    {t('dataContract.qualityAttributes.accuracy')}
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
                    {t('dataContract.creationDate')}
                  </p>
                  <p className="text-gray-600">
                    {new Date(contract.creation_date).toLocaleDateString()}
                  </p>
                  <p className="text-lg font-bold text-gray-800">
                    {t('dataContract.lastUpdate')}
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
                    {t('dataContract.YAMLRepresentation')}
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
                    {t('dataContract.deleteConfirmation.title')}
                  </Dialog.Title>
                  <div className="mt-2">
                    <p className="text-sm text-gray-500">
                      {t('dataContract.deleteConfirmation.message')}
>>>>>>> origin/main
                    </p>
                  </div>
                </TabPanel>
                {/* Terms & Conditions Tab */}
                <TabPanel>
                  <div className="space-y-4">
                    <p className="text-lg font-bold text-gray-800">
                      {t(
                        'dataContract.createDataContract.dataContractTermsAndRulesLabel'
                      )}
                    </p>
                    <p className="text-gray-600">{contract.terms_conditions}</p>
                  </div>
                </TabPanel>
                {/* Schema Tab */}
                <TabPanel>
                  <div className="space-y-4">
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.SchemaType')}
                    </p>
                    <p className="text-gray-600">{contract.schema?.type}</p>

                    {/* Loop through the schema list and display the columns */}
                    {Array.isArray(contract.schema) &&
                    contract.schema.length > 0 ? (
                      <table className="table-auto w-full text-left">
                        <thead>
                          <tr className="border-b-2">
                            <th className="p-2 text-gray-800">
                              {t('dataContract.schemaColumnNameLabel')}
                            </th>
                            <th className="p-2 text-gray-800">
                              {t('dataContract.schemaDataTypeLabel')}
                            </th>
                            <th className="p-2 text-gray-800">
                              {t('dataContract.schemaConstraintsLabel')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {contract.schema.map((field, index) => (
                            <tr key={index} className="border-b">
                              <td className="p-2 text-gray-600">
                                {field.columnName}
                              </td>
                              <td className="p-2 text-gray-600">
                                {field.dataType}
                              </td>
                              <td className="p-2 text-gray-600">
                                {field.constraints || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p className="text-gray-600">
                        {t('dataContract.noSchemaFields')}
                      </p>
                    )}
                  </div>
                </TabPanel>
                {/* Service Level Objectives Tab */}
                <TabPanel>
                  <div className="space-y-4">
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.serviceLevelObjectives.availability')}
                    </p>
                    <p className="text-gray-600">
                      {contract.service_level_objectives.availability}
                    </p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.serviceLevelObjectives.retention')}
                    </p>
                    <p className="text-gray-600">
                      {contract.service_level_objectives.retention}
                    </p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.serviceLevelObjectives.latency')}
                    </p>
                    <p className="text-gray-600">
                      {contract.service_level_objectives.latency}
                    </p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.serviceLevelObjectives.freshness')}
                    </p>
                    <p className="text-gray-600">
                      {contract.service_level_objectives.freshness}
                    </p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.serviceLevelObjectives.frequency')}
                    </p>
                    <p className="text-gray-600">
                      {contract.service_level_objectives.frequency}
                    </p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.serviceLevelObjectives.backup')}
                    </p>
                    <p className="text-gray-600">
                      {contract.service_level_objectives.backup}
                    </p>
                  </div>
                </TabPanel>
                {/* Quality Attributes Tab */}
                <TabPanel>
                  <div className="space-y-4">
                    {contract.quality_attributes &&
                    Object.keys(contract.quality_attributes).length > 0 ? (
                      Object.entries(contract.quality_attributes).map(
                        ([key, value], index) => (
                          <div key={index}>
                            <p className="text-lg font-bold text-gray-800">
                              {/* Display the translated key */}
                              {t(`dataContract.qualityAttributes.${key}`, key)}
                            </p>
                            <p className="text-gray-600">
                              {/* Display the actual value */}
                              {value as string}
                            </p>
                          </div>
                        )
                      )
                    ) : (
                      <p className="text-gray-600">
                        {t('dataContract.noQualityAttributes')}
                      </p>
                    )}
                  </div>
                </TabPanel>

                {/* Dates Tab */}
                <TabPanel>
                  <div className="space-y-4">
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.creationDate')}
                    </p>
                    <p className="text-gray-600">
                      {new Date(contract.creation_date).toLocaleDateString()}
                    </p>
                    <p className="text-lg font-bold text-gray-800">
                      {t('dataContract.lastUpdate')}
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
                      {t('dataContract.YAMLRepresentation')}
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
                      {t('dataContract.deleteConfirmation.title')}
                    </Dialog.Title>
                    <div className="mt-2">
                      <p className="text-sm text-gray-500">
                        {t('dataContract.deleteConfirmation.message')}
                      </p>
                    </div>
                    <div className="mt-4">
                      <Button
                        className="inline-flex justify-center px-4 py-2 text-sm font-medium text-red-900 bg-red-100 border border-transparent rounded-md hover:bg-red-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-red-500"
                        onClick={handleDelete}
                      >
                        {t('dataContract.deleteConfirmation.deleteButton')}
                      </Button>
                      <Button
                        className="ml-3 inline-flex justify-center px-4 py-2 text-sm font-medium text-blue-900 bg-blue-100 border border-transparent rounded-md hover:bg-blue-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500"
                        onClick={() => setShowDeleteConfirmation(false)}
                      >
                        {t('dataContract.deleteConfirmation.cancelButton')}
                      </Button>
                    </div>
                  </div>
                </Transition.Child>
              </div>
            </Dialog>
          </Transition>
        </div>
      )}
    </Layout>
  );
}
