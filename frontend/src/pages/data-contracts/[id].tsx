import type React from 'react';
import { useState, Fragment } from 'react';
import { useRouter } from 'next/router';
import {
  useGetDataContractQuery,
  useDeleteDataContractMutation,
  useListDataContractVersionsQuery,
  useGetDataContractYAMLVersionQuery,
} from '../../modules/data-contract/data-contract';
import DifferenceViewer from '../../modules/data-contract/views/DifferenceViewer';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useSelector } from 'react-redux';
import type {
  TeamMember,
  Version,
} from '../../modules/data-contract/interface';
import Layout from '@/common/components/Dashboard/Layout';
import { useTranslation } from 'react-i18next';
import { Dialog, Transition } from '@headlessui/react';
import yaml from 'js-yaml';
import { EditDataContract } from '../../modules/data-contract/views/edit';
import { skipToken } from '@reduxjs/toolkit/query';
import { RollbackButton } from '@/modules/data-contract/components/RollbackButton';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import {
  ArrowLeft,
  Edit3,
  Trash2,
  FileText,
  History,
  Database,
  Eye,
  AlertTriangle,
  Loader2,
  Shield,
  Package,
} from 'lucide-react';
import TopBar from '@/common/components/Dashboard/TopBar';
import { YamlPreview } from '@/modules/data-contract/components/yamlPreview';

const STATUS_BADGE: Record<string, { bg: string; text: string }> = {
  active: { bg: '#DCFCE7', text: '#56A09A' },
  draft: { bg: '#F3F4F6', text: '#1E2939' },
  deprecated: { bg: '#FEF3C7', text: '#D97706' },
};

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();
  const [selectedTab, setSelectedTab] = useState(0);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [showEditForm, setShowEditForm] = useState(false);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(
    null
  );
  const [showDifferenceViewer, setShowDifferenceViewer] = useState(false);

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

  const { data: dataProductsResponse } = useListDataProductsQuery({
    page: 1,
    filter: 'All',
    tab: '1',
  });
  const dataProducts = dataProductsResponse?.resources ?? [];
  const consumerProducts = dataProducts.filter((p: any) =>
    p.output_ports?.some(
      (port: { dataContractId: string }) => port.dataContractId === contractId
    )
  );

  const versions = versionsData?.versions || [];

  // Backend may return properties as an object map instead of an array
  const schemaProperties: any[] = (() => {
    const raw = contract?.schema?.properties;
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    return Object.entries(raw).map(([name, val]) => ({
      name,
      ...(typeof val === 'object' && val !== null ? val : {}),
    }));
  })();

  const [deleteDataContract] = useDeleteDataContractMutation();

  const canDelete = deleteInput.toLowerCase() === 'delete';

  const openDelete = () => {
    setDeleteInput('');
    setShowDeleteConfirmation(true);
  };
  const closeEditForm = () => {
    setShowEditForm(false);
  };

  const closeDelete = () => {
    setDeleteInput('');
    setShowDeleteConfirmation(false);
  };

  const handleDelete = async () => {
    if (!canDelete || !contractId) return;
    try {
      await deleteDataContract(contractId).unwrap();
      closeDelete();
      router.push('/data-contracts');
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
    }
  };

  const yamlRepresentation = contract
    ? yaml.dump(contract, { indent: 2, lineWidth: -1, noRefs: true })
    : '';

  const lastUpdated =
    versions.length > 0
      ? versions[0].last_modified
      : contract?.contractCreatedTs;

  const formatDate = (ts: string | undefined) => {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('en-GB');
  };

  const badge =
    STATUS_BADGE[contract?.status?.toLowerCase() ?? ''] ?? STATUS_BADGE.draft;

  const tabs = [
    { id: 0, label: t('dataContractDetails.generalInformation') },
    { id: 1, label: t('dataContractDetails.schema') },
    { id: 2, label: t('dataContractDetails.yamlRepresentation') },
    { id: 3, label: t('dataContractDetails.versionsTab') },
    {
      id: 4,
      label:
        t('dataContractDetails.activeDataProducts') || 'Active Data Products',
    },
  ];

  if (isLoading || isLoadingVersions) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="flex items-center gap-3 text-[#56A09A]">
            <Loader2 className="w-8 h-8 animate-spin" />
            <div className="text-xl font-medium">
              {t('dataContractDetails.loading')}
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
          <div className="flex items-center gap-3 text-red-600">
            <AlertTriangle className="w-8 h-8" />
            <div className="text-xl font-medium">
              {t('dataContractDetails.errorLoadingContractDetails')}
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
          <div className="flex items-center gap-3 text-gray-600">
            <FileText className="w-8 h-8" />
            <div className="text-xl font-medium">
              {t('dataContractDetails.contractNotFound')}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <TopBar route="" />
      {showEditForm ? (
        <EditDataContract
          panelState={showEditForm}
          closePanel={closeEditForm}
          refetch={refetch}
        />
      ) : (
        <div className="min-h-full px-8 py-6 flex flex-col gap-6">
          {/* ── Back link ── */}
          <button
            onClick={() => router.push('/data-contracts')}
            className="inline-flex items-center gap-2 text-[16px] leading-6 text-[#56A09A] hover:text-[#4a908a] transition-colors w-fit"
          >
            <ArrowLeft className="w-4 h-4" />
            {t('dataContractDetails.back')}
          </button>

          {/* ── Page header ── */}
          <div className="flex items-start justify-between">
            {/* Left: title + meta */}
            <div className="flex flex-col gap-3">
              <h1 className="text-[30px] font-bold leading-[36px] text-[#0B0B0B]">
                {contract.name}
              </h1>
              <div className="flex items-center gap-3 flex-wrap">
                <span
                  className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 capitalize"
                  style={{ backgroundColor: badge.bg, color: badge.text }}
                >
                  {contract.status}
                </span>
                <span className="text-[14px] leading-5 text-[#717171]">
                  {t('dataContractDetails.created') || 'Created'}:{' '}
                  {formatDate(contract.contractCreatedTs)}
                </span>
                <span className="text-[14px] leading-5 text-[#717171]">
                  {t('dataContractDetails.owner')}: {owner?.username ?? '—'}
                </span>
              </div>
            </div>

            {/* Right: action buttons */}
            {isOwner && (
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => setShowEditForm(true)}
                  className="inline-flex items-center gap-0.5 h-9 px-[13px] bg-[#fcfbfc] border border-[#EBE6E8] rounded-[6px] text-[14px] font-medium text-[#0B0B0B] shadow-[0_1px_1px_rgba(0,0,0,0.05)] hover:bg-gray-50 transition-colors"
                >
                  <Edit3 className="w-4 h-4" />
                  {t('dataContractDetails.editButton')}
                </button>
                <button
                  onClick={openDelete}
                  className="inline-flex items-center gap-2 h-9 px-[13px] bg-[#fcfbfc] border border-[#EBE6E8] rounded-[6px] text-[14px] font-medium text-[#e7000b] shadow-[0_1px_1px_rgba(0,0,0,0.05)] hover:bg-red-50 hover:border-red-200 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  {t('dataContractDetails.deleteConfirmation.deleteButton')}
                </button>
              </div>
            )}
          </div>

          {/* ── Stats cards ── */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              {
                label: t('dataContractDetails.schemaType'),
                value: contract.schema.physicalType,
              },
              {
                label: t('dataContractDetails.properties'),
                value: schemaProperties.length,
              },
              {
                label: t('dataContractDetails.versions'),
                value: versions.length,
              },
              {
                label:
                  t('dataContractDetails.activeConsumers') ||
                  'Active Consumers',
                value: consumerProducts.length,
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="bg-white border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-1"
              >
                <span className="text-[12px] font-semibold leading-4 text-[#0B0B0B]">
                  {stat.label}
                </span>
                <span className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                  {stat.value}
                </span>
              </div>
            ))}
          </div>

          {/* ── Tab bar (standalone, NOT inside the card) ── */}
          <div className="border-b border-[#EBE6E8] pb-px">
            <div className="flex items-start gap-8">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setSelectedTab(tab.id)}
                  className={`pb-[14px] pt-3 px-1 text-[14px] font-medium leading-5 border-b-2 -mb-px transition-colors whitespace-nowrap ${
                    selectedTab === tab.id
                      ? 'border-[#56A09A] text-[#56A09A]'
                      : 'border-transparent text-[#717171] hover:text-[#0B0B0B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* ── Content card (separate from tabs, with gap above) ── */}
          <div className="bg-white border border-[#EBE6E8] rounded-[8px] p-[33px] mt-6">
            {/* ── General Information ── */}
            {selectedTab === 0 && (
              <div className="flex flex-col gap-8">
                {/* Contract Metadata — 4 bordered cells */}
                <div className="flex flex-col gap-4">
                  <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                    {t('dataContractDetails.contractMetadata') ||
                      'Contract Metadata'}
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      {
                        label: t('dataContractDetails.contractName'),
                        value: contract.name,
                      },
                      {
                        label:
                          t('dataContractDetails.currentVersion') ||
                          'Current Version',
                        value: contract.version,
                      },
                      {
                        label: t('dataContractDetails.created') || 'Created',
                        value: formatDate(contract.contractCreatedTs),
                      },
                      {
                        label:
                          t('dataContractDetails.lastUpdated') ||
                          'Last Updated',
                        value: formatDate(lastUpdated),
                      },
                    ].map((field) => (
                      <div
                        key={field.label}
                        className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-1"
                      >
                        <span className="text-[12px] font-semibold leading-4 text-[#717171]">
                          {field.label}
                        </span>
                        <span className="text-[14px] font-medium leading-5 text-[#0B0B0B] break-all">
                          {field.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <hr className="border-[#EBE6E8]" />

                {/* Status & Ownership — 2 bordered cells */}
                <div className="flex flex-col gap-4">
                  <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                    {t('dataContractDetails.statusOwnership') ||
                      'Status & Ownership'}
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-[9px]">
                      <span className="text-[12px] font-semibold leading-4 text-[#717171]">
                        {t('dataContractDetails.status')}
                      </span>
                      <span
                        className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 capitalize w-fit"
                        style={{ backgroundColor: badge.bg, color: badge.text }}
                      >
                        {contract.status}
                      </span>
                    </div>
                    <div className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-2">
                      <span className="text-[12px] font-semibold leading-4 text-[#717171]">
                        {t('dataContractDetails.contractOwner') ||
                          'Contract Owner'}
                      </span>
                      <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
                        {owner?.username ?? '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <hr className="border-[#EBE6E8]" />

                {/* Description Details — stacked rows */}
                <div className="flex flex-col gap-4">
                  <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                    {t('dataContractDetails.descriptionDetails')}
                  </h3>
                  <div className="flex flex-col gap-4">
                    <div className="p-[21px] rounded-[8px] bg-[#eff6ff] border border-[#bedbff] flex flex-col gap-2">
                      <span className="text-[14px] font-semibold leading-5 text-[#1c398e]">
                        {t('dataContractDetails.purposeLabel') || 'Purpose'}
                      </span>
                      <p className="text-[14px] leading-5 text-[#193cb8]">
                        {contract.description.purpose || '—'}
                      </p>
                    </div>
                    <div className="p-[21px] rounded-[8px] bg-[#fefce8] border border-[#fef08a] flex flex-col gap-2">
                      <span className="text-[14px] font-semibold leading-5 text-[#733e0a]">
                        {t('dataContractDetails.limitationsLabel') ||
                          'Limitations'}
                      </span>
                      <p className="text-[14px] leading-5 text-[#894b00]">
                        {contract.description.limitations || '—'}
                      </p>
                    </div>
                    <div className="p-[21px] rounded-[8px] bg-[#f0fdf4] border border-[#b9f8cf] flex flex-col gap-2">
                      <span className="text-[14px] font-semibold leading-5 text-[#56a09a]">
                        {t('dataContractDetails.usageLabel') || 'Usage'}
                      </span>
                      <p className="text-[14px] leading-5 text-[#56a09a]">
                        {contract.description.usage || '—'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── Schema Tab ── */}
            {selectedTab === 1 && (
              <div className="flex flex-col gap-6">
                {/* Schema Fields table */}
                <div className="flex flex-col gap-4">
                  <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                    {t('dataContractDetails.schemaFields') || 'Schema Fields'}
                  </h3>
                  {schemaProperties.length > 0 ? (
                    <div className="border border-[#EBE6E8] rounded-[8px] overflow-hidden">
                      <table className="min-w-full divide-y divide-[#EBE6E8]">
                        <thead className="bg-[#f9fafb]">
                          <tr>
                            {[
                              t('dataContractDetails.columnName'),
                              t('dataContractDetails.logicalType') ||
                                'Logical Type',
                              t('dataContractDetails.physicalTypeProp') ||
                                'Physical Type',
                              t('dataContractDetails.nullable') || 'Nullable',
                              t('dataContractDetails.constraints'),
                            ].map((h) => (
                              <th
                                key={h}
                                className="px-4 py-3 text-left text-[14px] font-medium text-[#0B0B0B] whitespace-nowrap"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-[#EBE6E8]">
                          {schemaProperties.map(
                            (field: Record<string, any>, index: number) => {
                              const isNullable = field.nullable !== false;
                              const constraintList: string[] = Array.isArray(
                                field.constraints
                              )
                                ? field.constraints
                                : Object.keys(field)
                                    .filter(
                                      (k) =>
                                        ![
                                          'name',
                                          'logicalType',
                                          'physicalType',
                                          'nullable',
                                          'quality',
                                          'description',
                                        ].includes(k) && field[k] === true
                                    )
                                    .map((k) =>
                                      k
                                        .replace(/([A-Z])/g, '_$1')
                                        .toUpperCase()
                                        .replace(/^_/, '')
                                    );
                              return (
                                <tr
                                  key={index}
                                  className="hover:bg-[#f9fafb] transition-colors"
                                >
                                  {/* Column Name */}
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span className="text-[14px] font-semibold text-[#0B0B0B]">
                                      {field.name}
                                    </span>
                                  </td>
                                  {/* Logical Type */}
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    {field.logicalType ? (
                                      <span className="inline-block text-[12px] font-semibold px-2 py-1 rounded-[4px] bg-[#dbeafe] text-[#193cb8] leading-4">
                                        {field.logicalType}
                                      </span>
                                    ) : (
                                      <span className="text-[14px] text-[#717171]">
                                        —
                                      </span>
                                    )}
                                  </td>
                                  {/* Physical Type */}
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    {field.physicalType ? (
                                      <code className="text-[12px] text-[#717171] font-mono">
                                        {field.physicalType}
                                      </code>
                                    ) : (
                                      <span className="text-[14px] text-[#717171]">
                                        —
                                      </span>
                                    )}
                                  </td>
                                  {/* Nullable */}
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span
                                      className={`text-[12px] font-semibold leading-4 ${isNullable ? 'text-[#56a09a]' : 'text-[#e7000b]'}`}
                                    >
                                      {isNullable ? 'Yes' : 'No'}
                                    </span>
                                  </td>
                                  {/* Constraints */}
                                  <td className="px-4 py-3">
                                    {constraintList.length > 0 ? (
                                      <div className="flex flex-wrap gap-1">
                                        {constraintList.map((c, ci) => (
                                          <span
                                            key={ci}
                                            className="inline-block text-[12px] font-semibold px-2 py-1 rounded-[4px] bg-[#ffedd4] text-[#9f2d00] leading-4 whitespace-nowrap"
                                          >
                                            {c}
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-[14px] text-[#717171]">
                                        —
                                      </span>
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
                    <div className="border border-[#EBE6E8] rounded-[8px] py-12 flex flex-col items-center justify-center gap-3">
                      <Database className="w-10 h-10 text-gray-300" />
                      <p className="text-[14px] text-[#717171]">
                        {t('dataContractDetails.noSchemaFields')}
                      </p>
                    </div>
                  )}
                </div>

                {/* Field Descriptions — 2-col grid */}
                {schemaProperties.length > 0 && (
                  <div className="flex flex-col gap-4">
                    <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                      {t('dataContractDetails.fieldDescriptions') ||
                        'Field Descriptions'}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {schemaProperties.map(
                        (field: Record<string, any>, index: number) => {
                          const isNullable = field.nullable !== false;
                          return (
                            <div
                              key={index}
                              className="border border-[#EBE6E8] rounded-[8px] p-[17px] flex flex-col gap-2"
                            >
                              <span className="text-[14px] font-semibold leading-5 text-[#0B0B0B]">
                                {field.name}
                              </span>
                              {field.description ? (
                                <p className="text-[14px] leading-5 text-[#717171]">
                                  {field.description}
                                </p>
                              ) : null}
                              <div className="flex flex-wrap gap-2 mt-1">
                                {field.logicalType && (
                                  <span className="text-[12px] px-2 py-1 rounded-[4px] bg-[#f3f4f6] text-[#0B0B0B] leading-4">
                                    {field.logicalType}
                                  </span>
                                )}
                                {isNullable && (
                                  <span className="text-[12px] px-2 py-1 rounded-[4px] bg-[#dcfce7] text-[#56a09a] leading-4">
                                    Nullable
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}

                {/* Quality Checks */}
                {((contract.schema?.quality?.length ?? 0) > 0 ||
                  schemaProperties.some(
                    (prop) => (prop.quality?.length ?? 0) > 0
                  )) && (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center gap-2">
                      <Shield className="w-5 h-5 text-[#56A09A]" />
                      <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                        {t('dataContract.addDataContract.qualityChecksLabel')}
                      </h3>
                    </div>
                    <div className="border border-[#EBE6E8] rounded-[8px] overflow-hidden">
                      <table className="min-w-full divide-y divide-[#EBE6E8]">
                        <thead className="bg-[#f9fafb]">
                          <tr>
                            {[
                              'qualityCheckNameLabel',
                              'qualityCheckTypeLabel',
                              'qualityCheckQueryLabel',
                              'qualityCheckConstraintsLabel',
                            ].map((key) => (
                              <th
                                key={key}
                                className="px-4 py-3 text-left text-[14px] font-medium text-[#0B0B0B]"
                              >
                                {t(`dataContract.addDataContract.${key}`)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-[#EBE6E8]">
                          {contract.schema?.quality?.map((qc, qi) => (
                            <tr
                              key={`obj-qc-${qi}`}
                              className="hover:bg-[#f9fafb] transition-colors"
                            >
                              <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                {qc.name}
                              </td>
                              <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                {contract.schema.name}
                              </td>
                              <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                {qc.query}
                              </td>
                              <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                {Object.keys(qc)
                                  .filter(
                                    (k) =>
                                      !['name', 'type', 'query'].includes(k)
                                  )
                                  .map(
                                    (k) =>
                                      `${k}: ${JSON.stringify((qc as any)[k])}`
                                  )
                                  .join(', ') || '—'}
                              </td>
                            </tr>
                          ))}
                          {schemaProperties.flatMap((prop: any, pi: number) =>
                            prop.quality?.map((qc: any, qi: number) => (
                              <tr
                                key={`prop-${pi}-qc-${qi}`}
                                className="hover:bg-[#f9fafb] transition-colors"
                              >
                                <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                  {qc.name}
                                </td>
                                <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                  {prop.name}
                                </td>
                                <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                  {qc.query}
                                </td>
                                <td className="px-4 py-4 text-[14px] text-[#0B0B0B]">
                                  {Object.keys(qc)
                                    .filter(
                                      (k) =>
                                        !['name', 'type', 'query'].includes(k)
                                    )
                                    .map(
                                      (k) =>
                                        `${k}: ${JSON.stringify((qc as any)[k])}`
                                    )
                                    .join(', ') || '—'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── YAML Tab ── */}
            {selectedTab === 2 && (
              <div className="flex flex-col gap-4">
                <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                  {t('dataContractDetails.yamlRepresentation')}
                </h3>
                <YamlPreview
                  content={yamlRepresentation}
                  title="Data Contract YAML"
                />
              </div>
            )}

            {/* ── Versions Tab ── */}
            {selectedTab === 3 && (
              <div className="flex flex-col gap-6">
                {/* Header */}
                <div className="flex items-center justify-between">
                  <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                    {t('dataContractDetails.versionHistory')}
                  </h3>
                  <span className="text-[14px] font-semibold text-[#56A09A]">
                    {versions.length}{' '}
                    {t('dataContractDetails.totalVersions') || 'Total Versions'}
                  </span>
                </div>

                {versions.length > 0 ? (
                  <>
                    {/* Version cards — newest first (index 0 = current) */}
                    <div className="flex flex-col gap-4">
                      {[...versions]
                        .reverse()
                        .map((version: Version, revIdx: number) => {
                          const isCurrent =
                            version.is_latest === 'true' ||
                            versions.indexOf(version) === 0;
                          const versionLabel =
                            version.version_id ??
                            `v${versions.indexOf(version) + 1}`;
                          const isNotCurrent = !isCurrent;
                          return (
                            <div
                              key={version.version_id}
                              className="rounded-[8px] p-[21px] flex flex-col gap-3"
                              style={{
                                background: isCurrent
                                  ? 'rgba(0,141,93,0.05)'
                                  : '#ffffff',
                                border: `1px solid ${isCurrent ? '#56a09a' : '#ebe6e8'}`,
                                boxShadow: isCurrent
                                  ? '0px 4px 6px -1px rgba(0,0,0,0.1), 0px 2px 4px -2px rgba(0,0,0,0.1)'
                                  : 'none',
                              }}
                            >
                              {/* Top row: version + badge | size */}
                              <div className="flex items-start justify-between">
                                <div className="flex flex-col gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[16px] font-bold leading-6 text-[#0B0B0B]">
                                      {versionLabel}
                                    </span>
                                    {isCurrent ? (
                                      <span className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 bg-[#dcfce7] text-[#56a09a]">
                                        {t('dataContractDetails.current')}
                                      </span>
                                    ) : (
                                      <span className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 bg-[#f3f4f6] text-[#1e2939]">
                                        {t('dataContractDetails.previous') ||
                                          'Previous'}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[14px] leading-5 text-[#717171]">
                                    {t('dataContractDetails.released') ||
                                      'Released'}
                                    :{' '}
                                    {new Date(
                                      version.last_modified
                                    ).toLocaleString('en-GB')}
                                  </span>
                                </div>
                                <span className="text-[14px] font-medium leading-5 text-[#0B0B0B]">
                                  {version.size != null
                                    ? `${version.size} bytes`
                                    : '—'}
                                </span>
                              </div>

                              {/* Divider + actions row */}
                              <div className="border-t border-[#EBE6E8] pt-3 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {/* View Diff — available for all but the oldest version */}
                                  {revIdx < versions.length - 1 && (
                                    <button
                                      onClick={() => {
                                        setSelectedVersionId(
                                          version.version_id
                                        );
                                        setShowDifferenceViewer(true);
                                      }}
                                      className="inline-flex items-center gap-1.5 h-8 px-3 border border-[#EBE6E8] rounded-[6px] text-[13px] font-medium text-[#717171] bg-white hover:bg-[#f9fafb] hover:text-[#0B0B0B] transition-colors"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      {t('dataContractDetails.viewDiff')}
                                    </button>
                                  )}
                                </div>

                                {/* Rollback — only for non-current versions, owner only */}
                                {isNotCurrent && isOwner && (
                                  <RollbackButton
                                    contractId={contract.id}
                                    versionId={version.version_id}
                                    contractName={contract.name}
                                    versionLabel={versionLabel}
                                  />
                                )}
                              </div>

                              {/* Diff viewer inline */}
                              {yamlVersionData &&
                                showDifferenceViewer &&
                                selectedVersionId === version.version_id && (
                                  <div className="mt-2">
                                    <DifferenceViewer
                                      contractId={contract.id}
                                      objectName={contract.name}
                                      versionId={selectedVersionId as string}
                                    />
                                  </div>
                                )}
                            </div>
                          );
                        })}
                    </div>

                    {/* Footer stats bar */}
                    <div className="bg-[#f9fafb] border border-[#EBE6E8] rounded-[8px] p-[17px] grid grid-cols-3 gap-4">
                      {[
                        {
                          label:
                            t('dataContractDetails.currentVersion') ||
                            'Current Version',
                          value: contract.version,
                        },
                        {
                          label:
                            t('dataContractDetails.totalVersions') ||
                            'Total Versions',
                          value: versions.length,
                        },
                        {
                          label:
                            t('dataContractDetails.lastUpdated') ||
                            'Last Updated',
                          value: formatDate(versions[0]?.last_modified),
                        },
                      ].map((stat) => (
                        <div key={stat.label} className="flex flex-col gap-1">
                          <span className="text-[12px] font-semibold leading-4 text-[#717171]">
                            {stat.label}
                          </span>
                          <span className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                            {stat.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="border border-[#EBE6E8] rounded-[8px] py-12 flex flex-col items-center justify-center gap-3">
                    <History className="w-10 h-10 text-gray-300" />
                    <p className="text-[14px] text-[#717171]">
                      {t('dataContractDetails.noVersionsAvailable')}
                    </p>
                  </div>
                )}

                {isLoadingYamlVersion && (
                  <div className="flex items-center justify-center py-4 gap-2">
                    <Loader2 className="w-5 h-5 animate-spin text-[#56A09A]" />
                    <span className="text-[14px] text-[#717171]">
                      {t('dataContractDetails.loadingYaml')}
                    </span>
                  </div>
                )}
                {yamlVersionError && (
                  <div className="flex items-center justify-center py-4 gap-2 text-red-600">
                    <AlertTriangle className="w-5 h-5" />
                    <span className="text-[14px]">
                      {t('dataContractDetails.errorLoadingYaml')}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* ── Active Data Products Tab ── */}
            {selectedTab === 4 &&
              (() => {
                const running = consumerProducts.filter((p: any) => {
                  const at = (p.access_type ?? '').toLowerCase();
                  return at === 'public' || at === 'teamonly';
                }).length;
                const stoppedOrError = consumerProducts.filter(
                  (p: any) => (p.access_type ?? '').toLowerCase() === 'private'
                ).length;
                const totalConsumers = consumerProducts.reduce(
                  (acc: number, p: any) => {
                    if (!p.consumers) return acc;
                    return (
                      acc +
                      p.consumers
                        .split(',')
                        .filter((c: string) => c.trim().length > 0).length
                    );
                  },
                  0
                );

                return (
                  <div className="flex flex-col gap-6">
                    {/* Title + subtitle */}
                    <div>
                      <h3 className="text-[18px] font-bold leading-7 text-[#0B0B0B]">
                        {t('dataContractDetails.activeDataProducts') ||
                          'Active Data Products'}
                      </h3>
                      <p className="text-[14px] leading-5 text-[#717171] mt-1">
                        {t('dataContractDetails.activeDataProductsSubtitle') ||
                          'Data products currently using this contract as their governing schema.'}
                      </p>
                    </div>

                    {/* Mini-stats row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {[
                        {
                          label:
                            t('dataContractDetails.totalProducts') ||
                            'Total Products',
                          value: consumerProducts.length,
                          color: '#56a09a',
                        },
                        {
                          label: t('dataContractDetails.running') || 'Running',
                          value: running,
                          color: '#56a09a',
                        },
                        {
                          label:
                            t('dataContractDetails.stoppedError') ||
                            'Stopped / Error',
                          value: stoppedOrError,
                          color: '#717171',
                        },
                        {
                          label:
                            t('dataContractDetails.totalConsumers') ||
                            'Total Consumers',
                          value: totalConsumers,
                          color: '#645cf6',
                        },
                      ].map((stat) => (
                        <div
                          key={stat.label}
                          className="bg-[#f9fafb] border border-[#EBE6E8] rounded-[8px] px-4 py-3 flex flex-col gap-1"
                        >
                          <span
                            className="text-[22px] font-bold leading-7"
                            style={{ color: stat.color }}
                          >
                            {stat.value}
                          </span>
                          <span className="text-[12px] font-semibold leading-4 text-[#717171]">
                            {stat.label}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Table */}
                    {consumerProducts.length > 0 ? (
                      <div className="border border-[#EBE6E8] rounded-[8px] overflow-hidden">
                        <table className="min-w-full">
                          {/* Header */}
                          <thead>
                            <tr className="bg-[#f9fafb] border-b border-[#EBE6E8]">
                              {[
                                t('dataContractDetails.dataProduct') ||
                                  'Data Product',
                                t('dataContractDetails.pipeline') || 'Pipeline',
                                t('dataContractDetails.status'),
                                t('dataContractDetails.consumers') ||
                                  'Consumers',
                                t('dataContractDetails.lastRun') || 'Last Run',
                                t('dataContractDetails.version') || 'Version',
                              ].map((h) => (
                                <th
                                  key={h}
                                  className="px-4 py-3 text-left text-[13px] font-medium text-[#0B0B0B] whitespace-nowrap"
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {consumerProducts.map(
                              (product: any, idx: number) => {
                                const statusRaw = (
                                  product.access_type ??
                                  product.accessRole ??
                                  ''
                                ).toLowerCase();
                                const isStopped =
                                  statusRaw === 'stopped' ||
                                  statusRaw === 'error';
                                const statusLabel = isStopped
                                  ? 'Stopped'
                                  : 'Running';
                                const ownerMember = product.team?.members?.find(
                                  (m: any) => m.role === 'owner'
                                );
                                const ownerName =
                                  ownerMember?.name ??
                                  product.team?.name ??
                                  '—';
                                return (
                                  <tr
                                    key={product.id}
                                    className="border-b border-[#EBE6E8]"
                                    style={{
                                      background:
                                        idx % 2 === 0 ? '#ffffff' : '#f9fafb',
                                    }}
                                  >
                                    {/* Data Product: name + owner */}
                                    <td
                                      className="px-4 py-3"
                                      style={{ minWidth: 220 }}
                                    >
                                      <span className="block text-[13px] font-semibold text-[#0B0B0B] leading-5">
                                        {product.name}
                                      </span>
                                      <span className="block text-[11px] text-[#717171] leading-4 mt-0.5 whitespace-nowrap">
                                        Owner: {ownerName}
                                      </span>
                                    </td>
                                    {/* Pipeline */}
                                    <td
                                      className="px-4 py-3"
                                      style={{ minWidth: 160 }}
                                    >
                                      <span className="text-[12px] text-[#717171] leading-5">
                                        {product.data_pipeline || '—'}
                                      </span>
                                    </td>
                                    {/* Status badge */}
                                    <td
                                      className="px-4 py-3"
                                      style={{ minWidth: 100 }}
                                    >
                                      <span
                                        className="inline-flex items-center h-[22px] px-2 rounded-full text-[11px] font-semibold whitespace-nowrap"
                                        style={
                                          isStopped
                                            ? {
                                                background: '#f3f4f6',
                                                color: '#1e2939',
                                              }
                                            : {
                                                background: '#dcfce7',
                                                color: '#56a09a',
                                              }
                                        }
                                      >
                                        {statusLabel}
                                      </span>
                                    </td>
                                    {/* Consumers */}
                                    <td
                                      className="px-4 py-3 text-[13px] text-[#0B0B0B]"
                                      style={{ minWidth: 80 }}
                                    >
                                      {product.consumers ?? '—'}
                                    </td>
                                    {/* Last Run */}
                                    <td
                                      className="px-4 py-3 text-[12px] text-[#717171] whitespace-nowrap"
                                      style={{ minWidth: 100 }}
                                    >
                                      {product.last_update
                                        ? new Date(
                                            product.last_update
                                          ).toLocaleDateString('en-GB')
                                        : '—'}
                                    </td>
                                    {/* Version badge */}
                                    <td
                                      className="px-4 py-3"
                                      style={{ minWidth: 80 }}
                                    >
                                      {product.version ? (
                                        <span className="inline-flex items-center h-[22px] px-2 rounded-full text-[11px] font-semibold bg-[#f0fdf4] text-[#56a09a] whitespace-nowrap">
                                          {product.version.startsWith('v')
                                            ? product.version
                                            : `v${product.version}`}
                                        </span>
                                      ) : (
                                        <span className="text-[12px] text-[#717171]">
                                          —
                                        </span>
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
                      <div className="border border-[#EBE6E8] rounded-[8px] py-16 flex flex-col items-center justify-center gap-3">
                        <Package className="w-10 h-10 text-gray-300" />
                        <p className="text-[14px] text-[#717171]">
                          {t('dataContractDetails.noActiveDataProducts') ||
                            'No data products are linked to this contract.'}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        </div>
      )}

      {/* ── Delete confirmation dialog ── */}
      <Transition show={showDeleteConfirmation} as={Fragment}>
        <Dialog
          as="div"
          className="fixed inset-0 z-50 overflow-y-auto"
          onClose={closeDelete}
        >
          <div className="min-h-screen px-4 flex items-center justify-center">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Dialog.Overlay className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" />
            </Transition.Child>
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 flex flex-col items-center text-center">
                <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mb-5">
                  <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                    <AlertTriangle className="w-5 h-5 text-red-600" />
                  </div>
                </div>
                <Dialog.Title
                  as="h3"
                  className="text-[20px] font-bold text-[#0B0B0B] mb-2"
                >
                  {t('dataContract.deleteDataContract.confirmDel')}
                </Dialog.Title>
                <p className="text-[14px] text-[#717171] leading-6 mb-6">
                  {t('dataContract.deleteDataContract.textDel')}{' '}
                  <span className="font-semibold text-[#0B0B0B]">
                    {t('dataContract.deleteDataContract.cannotUndo')}
                  </span>
                </p>
                <div className="w-full mb-6 text-left">
                  <label className="block text-[13px] font-medium text-[#717171] mb-1.5">
                    {t('dataContract.deleteDataContract.typeToConfirm')}{' '}
                    <span className="font-bold text-[#0B0B0B]">
                      &quot;delete&quot;
                    </span>{' '}
                    {t('dataContract.deleteDataContract.toConfirm')}
                  </label>
                  <input
                    type="text"
                    value={deleteInput}
                    onChange={(e) => setDeleteInput(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' && canDelete && handleDelete()
                    }
                    placeholder="delete"
                    autoFocus
                    className="w-full h-[42px] px-3 border border-[#EBE6E8] rounded-[8px] text-[14px] text-[#0B0B0B] placeholder:text-[#0B0B0B]/30 focus:outline-none focus:ring-2 focus:ring-red-300 focus:border-red-400 transition-colors"
                  />
                  {deleteInput.length > 0 && !canDelete && (
                    <p className="mt-1.5 text-[12px] text-red-500">
                      {t('dataContract.deleteDataContract.nameMismatch')}
                    </p>
                  )}
                </div>
                <div className="flex w-full gap-3">
                  <button
                    type="button"
                    onClick={closeDelete}
                    className="flex-1 h-[42px] border border-[#EBE6E8] rounded-[8px] text-[14px] font-medium text-[#717171] hover:bg-gray-50 transition-colors"
                  >
                    {t('dataContract.deleteDataContract.cancelButton')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={!canDelete}
                    className="flex-1 h-[42px] bg-red-600 hover:bg-red-700 disabled:bg-red-200 disabled:cursor-not-allowed text-white rounded-[8px] text-[14px] font-medium transition-colors flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    {t('dataContract.deleteDataContract.deleteButton')}
                  </button>
                </div>
              </div>
            </Transition.Child>
          </div>
        </Dialog>
      </Transition>
    </Layout>
  );
}
