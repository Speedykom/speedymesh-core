import React, { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import {
  useGetDataContractQuery,
  useDeleteDataContractMutation,
  useUpdateDataContractMutation,
  useListDataContractVersionsQuery,
  useGetDataContractYAMLVersionQuery,
} from '../../modules/data-contract/data-contract';
import DifferenceViewer from '../../modules/data-contract/views/DifferenceViewer';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useSelector } from 'react-redux';
import {
  DataContract,
  TeamMember,
  TransformedDataContract,
  Version,
} from '../../modules/data-contract/interface';
import Layout from '@/common/components/Dashboard/Layout';
import { useTranslation } from 'react-i18next';
import { Dialog, Transition } from '@headlessui/react';
import yaml from 'js-yaml';
import { EditDataContract } from '../../modules/data-contract/views/edit';
import { toast } from 'react-toastify';
import { skipToken } from '@reduxjs/toolkit/query';
import { RollbackButton } from '@/modules/data-contract/components/RollbackButton';
import {
  ArrowLeft,
  Edit3,
  Trash2,
  FileText,
  Code2,
  History,
  Info,
  Database,
  Calendar,
  User,
  Tag,
  Eye,
  Save,
  X,
  AlertTriangle,
  CheckCircle,
  Clock,
  Loader2,
  Shield,
} from 'lucide-react';

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState(0);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [showEditForm, setShowEditForm] = useState(false);
  const [showYamlEditor, setShowYamlEditor] = useState(false);
  const [yamlContent, setYamlContent] = useState('');
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(
    null
  );

  const contractId = Array.isArray(id) ? id[0] : id;

  const {
    data: contract,
    error,
    isLoading,
    refetch,
  } = useGetDataContractQuery(contractId || '', {
    skip: !contractId,
  });

  const owner = contract?.team.find(
    (member: TeamMember) => member.role === 'owner'
  );
  const currentUserId = useSelector(selectCurrentUser)?.id || '';
  const isOwner = currentUserId === owner?.userID;
  const [showDifferenceViewer, setShowDifferenceViewer] = useState(false);

  const { data: versionsData, isLoading: isLoadingVersions } =
    useListDataContractVersionsQuery(contract?.name || '', {
      skip: !contract?.name,
    });

  const {
    data: yamlVersionData,
    isLoading: isLoadingYamlVersion,
    error: yamlVersionError,
  } = useGetDataContractYAMLVersionQuery(
    selectedVersionId && contract
      ? {
          id: contract.id,
          objectName: contract.name,
          versionId: selectedVersionId,
        }
      : skipToken,
    { skip: !selectedVersionId || !contract }
  );

  const versions = versionsData?.versions || [];
  const [deleteDataContract] = useDeleteDataContractMutation();
  const [updateDataContract] = useUpdateDataContractMutation();

  const handleDelete = async () => {
    if (contractId) {
      await deleteDataContract(contractId).unwrap();
      setShowDeleteConfirmation(false);
      router.push('/data-contracts');
    }
  };

  const filterRestrictedFields = (contract: any) => {
    const { ...editableFields } = contract;
    return editableFields;
  };

  const preserveRestrictedFields = (
    originalContract: DataContract,
    updatedContract: Partial<TransformedDataContract>
  ): Partial<TransformedDataContract> => {
    return {
      ...updatedContract,
      apiVersion: originalContract.apiVersion,
      kind: originalContract.kind,
      id: originalContract.id,
      name: originalContract.name,
      version: originalContract.version,
      team: originalContract.team,
      servers: originalContract.servers,
      contractCreatedTs: originalContract.contractCreatedTs,
    };
  };

  const yamlRepresentation = contract ? yaml.dump(contract) : '';

  const triggerDeleteConfirmation = () => setShowDeleteConfirmation(true);

  const handleEditClick = () => {
    setShowEditForm(true);
  };

  const closeEditForm = () => {
    setShowEditForm(false);
  };

  const handleYamlEditClick = () => {
    if (!yamlContent && contract) {
      const filteredContract = filterRestrictedFields(contract);
      setYamlContent(yaml.dump(filteredContract));
    }
    setShowYamlEditor(true);
  };

  const handleYamlChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setYamlContent(e.target.value);
  };

  const handleYamlSave = async () => {
    try {
      const updatedDataFromYaml = yaml.load(
        yamlContent
      ) as Partial<TransformedDataContract>;
      if (!contractId) {
        throw new Error('Contract ID is missing');
      }

      if (contract) {
        const updatedContract = preserveRestrictedFields(
          contract,
          updatedDataFromYaml
        );
        await updateDataContract({
          id: contractId,
          body: updatedContract,
        }).unwrap();
      }

      await refetch();
      setShowYamlEditor(false);
      toast.success(t('dataContract.yamlSaveSuccess'));
    } catch (e) {
      toast.error(t('dataContract.yamlInvalidError'));
    }
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'active':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'draft':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'deprecated':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'active':
        return <CheckCircle className="w-4 h-4" />;
      case 'draft':
        return <Clock className="w-4 h-4" />;
      case 'deprecated':
        return <AlertTriangle className="w-4 h-4" />;
      default:
        return <Info className="w-4 h-4" />;
    }
  };

  const tabs = [
    { id: 0, name: t('dataContract.GeneralInformation'), icon: Info },
    { id: 1, name: t('dataContract.Schema'), icon: Database },
    { id: 2, name: t('dataContract.YAMLRepresentation'), icon: Code2 },
    { id: 3, name: t('dataContract.Versions'), icon: History },
  ];

  if (isLoading || isLoadingVersions) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="flex items-center space-x-3 text-primary-600">
            <Loader2 className="w-8 h-8 animate-spin" />
            <div className="text-xl font-medium">
              {t('dataContract.loading')}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  if (error || yamlVersionError) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="flex items-center space-x-3 text-red-600">
            <AlertTriangle className="w-8 h-8" />
            <div className="text-xl font-medium">
              {t('dataContract.errorLoadingContractDetails')}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  if (!contract) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="flex items-center space-x-3 text-gray-600">
            <FileText className="w-8 h-8" />
            <div className="text-xl font-medium">
              {t('dataContract.contractNotFound')}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      {showEditForm ? (
        <EditDataContract
          panelState={showEditForm}
          closePanel={closeEditForm}
        />
      ) : showYamlEditor ? (
        <div className="max-w-6xl mx-auto p-6">
          <div className="bg-white rounded-xl shadow-lg border border-gray-200">
            <div className="p-6 border-b border-gray-200">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <Code2 className="w-6 h-6 text-primary-600" />
                  <h2 className="text-xl font-semibold text-gray-900">
                    YAML Editor
                  </h2>
                </div>
                <div className="flex items-center space-x-3">
                  <button
                    onClick={handleYamlSave}
                    className="inline-flex items-center px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors duration-200 font-medium"
                  >
                    <Save className="w-4 h-4 mr-2" />
                    Save YAML
                  </button>
                  <button
                    onClick={() => setShowYamlEditor(false)}
                    className="inline-flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors duration-200 font-medium"
                  >
                    <X className="w-4 h-4 mr-2" />
                    Cancel
                  </button>
                </div>
              </div>
            </div>
            <div className="p-6">
              <textarea
                className="w-full h-96 bg-gray-50 border border-gray-200 rounded-lg p-4 text-sm font-mono text-gray-700 focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors duration-200"
                value={yamlContent}
                onChange={handleYamlChange}
                placeholder="Enter YAML content..."
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="max-w-7xl mx-auto p-6">
          {/* Header Section */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-6">
              <button
                onClick={() => router.push('/data-contracts')}
                className="inline-flex items-center px-4 py-2 text-gray-600 hover:text-primary-600 hover:bg-primary-50 rounded-lg transition-colors duration-200 font-medium"
                title={t('dataContract.backTitle')}
              >
                <ArrowLeft className="w-5 h-5 mr-2" />
                {t('dataContract.back')}
              </button>

              {isOwner && (
                <div className="flex items-center space-x-3">
                  <button
                    onClick={handleEditClick}
                    className="inline-flex items-center px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors duration-200 font-medium"
                  >
                    <Edit3 className="w-4 h-4 mr-2" />
                    {t('dataContract.dataProductDetails.editButton')}
                  </button>
                  <button
                    onClick={handleYamlEditClick}
                    className="inline-flex items-center px-4 py-2 bg-primary-100 text-primary-700 rounded-lg hover:bg-primary-200 transition-colors duration-200 font-medium"
                  >
                    <Code2 className="w-4 h-4 mr-2" />
                    Edit YAML
                  </button>
                  <button
                    onClick={triggerDeleteConfirmation}
                    className="inline-flex items-center px-4 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors duration-200 font-medium"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl shadow-lg border border-gray-200 p-8">
              <div className="flex items-start justify-between mb-6">
                <div>
                  <h1 className="text-3xl font-bold text-gray-900 mb-2">
                    {contract.name}
                  </h1>
                  <div className="flex items-center space-x-4">
                    <div
                      className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(contract.status)}`}
                    >
                      {getStatusIcon(contract.status)}
                      <span className="ml-2 capitalize">{contract.status}</span>
                    </div>
                    <div className="flex items-center text-gray-500 text-sm">
                      <Calendar className="w-4 h-4 mr-1" />
                      {new Date(
                        contract.contractCreatedTs
                      ).toLocaleDateString()}
                    </div>
                    {owner && (
                      <div className="flex items-center text-gray-500 text-sm">
                        <User className="w-4 h-4 mr-1" />
                        {owner.userID}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2">
                  <h3 className="text-lg font-semibold text-gray-900 mb-3">
                    Description
                  </h3>
                  <div className="space-y-3">
                    <div>
                      <span className="text-sm font-medium text-gray-500">
                        Purpose:
                      </span>
                      <p className="text-gray-700 mt-1">
                        {contract.description.purpose}
                      </p>
                    </div>
                    <div>
                      <span className="text-sm font-medium text-gray-500">
                        Limitations:
                      </span>
                      <p className="text-gray-700 mt-1">
                        {contract.description.limitations}
                      </p>
                    </div>
                    <div>
                      <span className="text-sm font-medium text-gray-500">
                        Usage:
                      </span>
                      <p className="text-gray-700 mt-1">
                        {contract.description.usage}
                      </p>
                    </div>
                  </div>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-gray-900 mb-3">
                    Quick Stats
                  </h3>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <span className="text-sm font-medium text-gray-600">
                        Schema Type
                      </span>
                      <span className="text-sm text-gray-900">
                        {contract.schema.physicalType}
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <span className="text-sm font-medium text-gray-600">
                        Properties
                      </span>
                      <span className="text-sm text-gray-900">
                        {contract.schema?.properties?.length || 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                      <span className="text-sm font-medium text-gray-600">
                        Versions
                      </span>
                      <span className="text-sm text-gray-900">
                        {versions.length}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* TabGroup Section */}
          <div className="bg-white rounded-xl shadow-lg border border-gray-200">
            <div className="border-b border-gray-200">
              <nav className="flex space-x-8 px-6" aria-label="Tabs">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setSelectedTab(tab.id)}
                      className={`flex items-center py-4 px-1 border-b-2 font-medium text-sm transition-colors duration-200 ${
                        selectedTab === tab.id
                          ? 'border-primary-500 text-primary-600'
                          : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                      }`}
                    >
                      <Icon className="w-5 h-5 mr-2" />
                      {tab.name}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-6">
              {/* General Information Tab */}
              {selectedTab === 0 && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Contract Name
                        </label>
                        <div className="p-3 bg-gray-50 rounded-lg border">
                          <p className="text-gray-900">{contract.name}</p>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Status
                        </label>
                        <div
                          className={`inline-flex items-center px-3 py-2 rounded-lg text-sm font-medium border ${getStatusColor(contract.status)}`}
                        >
                          {getStatusIcon(contract.status)}
                          <span className="ml-2 capitalize">
                            {contract.status}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Created Date
                        </label>
                        <div className="p-3 bg-gray-50 rounded-lg border">
                          <p className="text-gray-900">
                            {new Date(
                              contract.contractCreatedTs
                            ).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">
                          Owner
                        </label>
                        <div className="p-3 bg-gray-50 rounded-lg border">
                          <p className="text-gray-900">
                            {owner?.userID || 'N/A'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Description Details
                    </label>
                    <div className="space-y-4">
                      <div className="p-4 bg-blue-50 rounded-lg border border-blue-200">
                        <h4 className="font-medium text-blue-900 mb-2">
                          Purpose
                        </h4>
                        <p className="text-blue-800">
                          {contract.description.purpose}
                        </p>
                      </div>
                      <div className="p-4 bg-yellow-50 rounded-lg border border-yellow-200">
                        <h4 className="font-medium text-yellow-900 mb-2">
                          Limitations
                        </h4>
                        <p className="text-yellow-800">
                          {contract.description.limitations}
                        </p>
                      </div>
                      <div className="p-4 bg-green-50 rounded-lg border border-green-200">
                        <h4 className="font-medium text-green-900 mb-2">
                          Usage
                        </h4>
                        <p className="text-green-800">
                          {contract.description.usage}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Schema Tab */}
              {selectedTab === 1 && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-gray-900">
                      Schema Information
                    </h3>
                    <div className="flex items-center space-x-2 text-sm text-gray-500">
                      <Database className="w-4 h-4" />
                      <span>{contract.schema.physicalType}</span>
                    </div>
                  </div>

                  {contract.schema?.properties?.length > 0 ? (
                    <div className="overflow-hidden border border-gray-200 rounded-lg">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Column Name
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Data Type
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Constraints
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {contract.schema.properties.map(
                            (field: Record<string, any>, index: number) => {
                              const constraints = Object.keys(field)
                                .filter(
                                  (key) =>
                                    key !== 'name' &&
                                    key !== 'logicalType' &&
                                    key !== 'quality'
                                )
                                .filter((key) => field[key] === true)
                                .map((key) =>
                                  key.replace(/([A-Z])/g, ' $1').trim()
                                );

                              return (
                                <tr
                                  key={index}
                                  className="hover:bg-gray-50 transition-colors duration-150"
                                >
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <div className="flex items-center">
                                      <Tag className="w-4 h-4 text-gray-400 mr-2" />
                                      <span className="text-sm font-medium text-gray-900">
                                        {field.name}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap">
                                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary-100 text-primary-800">
                                      {field.logicalType}
                                    </span>
                                  </td>
                                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    {constraints.length > 0 ? (
                                      <div className="flex flex-wrap gap-1">
                                        {constraints.map((constraint, idx) => (
                                          <span
                                            key={idx}
                                            className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-gray-100 text-gray-800"
                                          >
                                            {constraint}
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-gray-400">-</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            }
                          )}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-center py-12">
                      <Database className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                      <p className="text-gray-500">
                        {t('dataContract.noSchemaFields')}
                      </p>
                    </div>
                  )}

                  {contract.schema?.example?.length > 0 && (
                    <div className="mt-8">
                      <h4 className="text-lg font-semibold text-gray-900 mb-4">
                        Example Data
                      </h4>
                      <div className="overflow-hidden border border-gray-200 rounded-lg">
                        <table className="min-w-full divide-y divide-gray-200">
                          <thead className="bg-gray-50">
                            <tr>
                              {contract.schema.properties.map((prop) => (
                                <th
                                  key={prop.name}
                                  className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                                >
                                  {prop.name}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {contract.schema.example.map((row, index) => (
                              <tr
                                key={index}
                                className="hover:bg-gray-50 transition-colors duration-150"
                              >
                                {contract.schema.properties.map((prop) => (
                                  <td
                                    key={prop.name}
                                    className="px-6 py-4 whitespace-nowrap text-sm text-gray-900"
                                  >
                                    {row[prop.name] ?? '-'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Quality Checks Table */}
                  <div className="mt-8">
                    <div className="flex items-center space-x-2 mb-4">
                      <Shield className="w-5 h-5 text-primary-600" />
                      <h4 className="text-lg font-semibold text-gray-900">
                        {t('dataContract.addDataContract.qualityChecksLabel')}
                      </h4>
                    </div>
                    {(contract.schema?.quality?.length ?? 0) > 0 ||
                    contract.schema?.properties?.some(
                      (prop) => (prop.quality?.length ?? 0) > 0
                    ) ? (
                      <div className="overflow-hidden border border-gray-200 rounded-lg">
                        <table className="min-w-full divide-y divide-gray-200">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                {t(
                                  'dataContract.addDataContract.qualityCheckNameLabel'
                                )}
                              </th>
                              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                {t(
                                  'dataContract.addDataContract.qualityCheckTypeLabel'
                                )}
                              </th>
                              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                {t(
                                  'dataContract.addDataContract.qualityCheckQueryLabel'
                                )}
                              </th>
                              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                {t(
                                  'dataContract.addDataContract.qualityCheckConstraintsLabel'
                                )}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="bg-white divide-y divide-gray-200">
                            {contract.schema?.quality?.map((qc, qcIndex) => (
                              <tr
                                key={`object-qc-${qcIndex}`}
                                className="hover:bg-gray-50 transition-colors duration-150"
                              >
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {qc.name}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {t(
                                    'dataContract.addDataContract.qualityCheckObjectLabel'
                                  )}
                                  : {contract.schema.name}
                                </td>
                                <td className="px-6 py-4 text-sm text-gray-900">
                                  {qc.query}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {Object.keys(qc)
                                    .filter(
                                      (key) =>
                                        key !== 'name' &&
                                        key !== 'type' &&
                                        key !== 'query'
                                    )
                                    .map(
                                      (key) =>
                                        `${key}: ${JSON.stringify((qc as any)[key])}`
                                    )
                                    .join(', ')}
                                </td>
                              </tr>
                            ))}
                            {contract.schema?.properties?.flatMap(
                              (prop, index) =>
                                prop.quality?.map((qc, qcIndex) => (
                                  <tr
                                    key={`property-${prop.name}-${index}-qc-${qcIndex}`}
                                    className="hover:bg-gray-50 transition-colors duration-150"
                                  >
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                      {qc.name}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                      {t(
                                        'dataContract.addDataContract.qualityCheckPropertyLabel'
                                      )}
                                      : {prop.name}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-gray-900">
                                      {qc.query}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                      {Object.keys(qc)
                                        .filter(
                                          (key) =>
                                            key !== 'name' &&
                                            key !== 'type' &&
                                            key !== 'query'
                                        )
                                        .map(
                                          (key) =>
                                            `${key}: ${JSON.stringify((qc as any)[key])}`
                                        )
                                        .join(', ')}
                                    </td>
                                  </tr>
                                ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="text-center py-12">
                        <Shield className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                        <p className="text-gray-500">
                          {t('dataContract.noQualityChecks')}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedTab === 2 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-gray-900">
                      YAML Representation
                    </h3>
                    {isOwner && (
                      <button
                        onClick={handleYamlEditClick}
                        className="inline-flex items-center px-3 py-2 bg-primary-100 text-primary-700 rounded-lg hover:bg-primary-200 transition-colors duration-200 text-sm font-medium"
                      >
                        <Edit3 className="w-4 h-4 mr-2" />
                        Edit YAML
                      </button>
                    )}
                  </div>
                  <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
                    <pre className="text-sm text-gray-700 font-mono overflow-x-auto whitespace-pre-wrap">
                      {yamlRepresentation}
                    </pre>
                  </div>
                </div>
              )}

              {/* Versions Tab */}
              {selectedTab === 3 && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold text-gray-900">
                      Version History
                    </h3>
                    <div className="flex items-center space-x-2 text-sm text-gray-500">
                      <History className="w-4 h-4" />
                      <span>{versions.length} versions</span>
                    </div>
                  </div>

                  {versions && versions.length > 0 ? (
                    <div className="overflow-hidden border border-gray-200 rounded-lg">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Version ID
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Last Modified
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Size
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {versions.map((version: Version, index: number) => (
                            <tr
                              key={version.version_id}
                              className="hover:bg-gray-50 transition-colors duration-150"
                            >
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="flex items-center">
                                  <Tag className="w-4 h-4 text-gray-400 mr-2" />
                                  <span className="text-sm font-medium text-gray-900">
                                    {version.version_id}
                                  </span>
                                  {index === 0 && (
                                    <span className="ml-2 inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-green-100 text-green-800">
                                      Current
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                <div className="flex items-center">
                                  <Calendar className="w-4 h-4 text-gray-400 mr-2" />
                                  {new Date(
                                    version.last_modified
                                  ).toLocaleString()}
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                {version.size} bytes
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                                <div className="flex items-center space-x-2">
                                  {index !== versions.length - 1 && (
                                    <button
                                      onClick={() => {
                                        setSelectedVersionId(
                                          version.version_id
                                        );
                                        setShowDifferenceViewer(true);
                                      }}
                                      className="inline-flex items-center px-3 py-1 bg-blue-100 text-blue-700 rounded-lg hover:bg-blue-200 transition-colors duration-200 text-xs font-medium"
                                    >
                                      <Eye className="w-3 h-3 mr-1" />
                                      View Diff
                                    </button>
                                  )}
                                  {index !== 0 && isOwner && (
                                    <RollbackButton
                                      contractId={contract.id}
                                      versionId={version.version_id}
                                      contractName={contract.name}
                                    />
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="text-center py-12">
                      <History className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                      <p className="text-gray-500">
                        {t('dataContract.noVersionsAvailable')}
                      </p>
                    </div>
                  )}

                  {isLoadingYamlVersion && (
                    <div className="flex items-center justify-center py-4">
                      <Loader2 className="w-5 h-5 animate-spin text-primary-600 mr-2" />
                      <span className="text-sm text-gray-600">
                        {t('dataContract.loadingYaml')}
                      </span>
                    </div>
                  )}

                  {yamlVersionError && (
                    <div className="flex items-center justify-center py-4 text-red-600">
                      <AlertTriangle className="w-5 h-5 mr-2" />
                      <span className="text-sm">
                        {t('dataContract.errorLoadingYaml')}
                      </span>
                    </div>
                  )}

                  {yamlVersionData && showDifferenceViewer && (
                    <div className="mt-6">
                      <DifferenceViewer
                        contractId={contract.id}
                        objectName={contract.name}
                        versionId={selectedVersionId as string}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Delete Confirmation Modal */}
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
                  <Dialog.Overlay className="fixed inset-0 bg-black bg-opacity-50" />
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
                    <div className="flex items-center mb-4">
                      <div className="flex-shrink-0">
                        <AlertTriangle className="w-6 h-6 text-red-600" />
                      </div>
                      <div className="ml-3">
                        <Dialog.Title
                          as="h3"
                          className="text-lg font-medium leading-6 text-gray-900"
                        >
                          {t('dataContract.deleteConfirmation.title')}
                        </Dialog.Title>
                      </div>
                    </div>

                    <div className="mt-2">
                      <p className="text-sm text-gray-500">
                        {t('dataContract.deleteConfirmation.message')}
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-end space-x-3">
                      <button
                        onClick={() => setShowDeleteConfirmation(false)}
                        className="inline-flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors duration-200 font-medium"
                      >
                        {t('dataContract.deleteConfirmation.cancelButton')}
                      </button>
                      <button
                        onClick={handleDelete}
                        className="inline-flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors duration-200 font-medium"
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        {t('dataContract.deleteConfirmation.deleteButton')}
                      </button>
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
