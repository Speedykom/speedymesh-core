import type React from 'react';
import { useEffect, useState } from 'react';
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
import Layout from '@/common/components/layout/Layout';
import { BackButton } from '@/common/components/ui/BackButton';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import yaml from 'js-yaml';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { EditDataContract } from '../../modules/data-contract/views/edit';
import { skipToken } from '@reduxjs/toolkit/query';
import { RollbackButton } from '@/modules/data-contract/components/RollbackButton';
import { useListDataProductsQuery } from '@/modules/data-product/data-product';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { errorMetadata, logger } from '@/common/utils/logger';
import {
  Edit3,
  Trash2,
  User,
  FileText,
  History,
  Database,
  Eye,
  AlertTriangle,
  Shield,
  Package,
  Users,
  Tag,
  List,
  Calendar,
  PlayCircle,
} from 'lucide-react';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';
import Section from '@/common/components/ui/Section';
import { InlineLoader, PageLoader } from '@/common/components/ui/PageLoader';
import { ErrorState } from '@/common/components/ui/ErrorState';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { StatCard } from '@/common/components/ui/StatCard';
import { Status } from '@/common/components/ui/Status';
import Tabs from '@/common/components/ui/Tabs';
import { YamlPreview } from '@/modules/data-contract/components/yamlPreview';
import { motion, AnimatePresence } from 'framer-motion';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { Unauthorized } from '@/common/components/ui/Unauth';
import Button from '@/common/components/ui/Button';
import { getAgentAccess } from '@/modules/data-contract/utils/helpers';
import { isModuleEnabled } from '@/common/utils/modules';

const STATUS_BADGE: Record<
  string,
  { bg: string; text: string; border: string }
> = {
  active: {
    bg: '#DCFCE7',
    text: 'rgb(var(--color-primary))',
    border: '#bbf7d0',
  },
  draft: { bg: '#F3F4F6', text: '#1E2939', border: '#e5e7eb' },
  deprecated: { bg: '#FEF3C7', text: '#D97706', border: '#fde68a' },
};

export default function ContractDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const { t } = useTranslation();
  const { formatDate, formatDateTime } = useDateFormat();
  const [selectedTab, setSelectedTab] = useState('0');
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);
  const [showUpdateSuccess, setShowUpdateSuccess] = useState(false);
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

  useSetLastBreadcrumb(contract?.name);

  const owner = contract?.team.find(
    (member: TeamMember) => member.role === 'owner'
  );
  const currentUserId = useSelector(selectCurrentUser)?.id || '';
  const isOwner = currentUserId === owner?.userID;

  // A product's conformity badge links here to add the identifier checks:
  // open the editor for the owner, who reviews and saves them there.
  useEffect(() => {
    if (isOwner && router.query.identifierChecks) setShowEditForm(true);
  }, [isOwner, router.query.identifierChecks]);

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
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';
  const dataProducts = dataProductsResponse?.resources ?? [];
  const consumerProducts = dataProducts.filter(
    (p: any) => p.data_contract === contractId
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

  const openDelete = () => setShowDeleteConfirmation(true);
  const closeDelete = () => setShowDeleteConfirmation(false);
  const closeEditForm = () => setShowEditForm(false);

  const handleDelete = async () => {
    if (!contractId) return;
    try {
      await deleteDataContract(contractId).unwrap();
      router.push('/data-contracts?deleted=1');
    } catch (error) {
      logger.error('Data contract deletion failed', errorMetadata(error));
    }
  };

  const yamlRepresentation = contract
    ? yaml.dump(contract, { indent: 2, lineWidth: -1, noRefs: true })
    : '';

  const lastUpdated =
    versions.length > 0
      ? versions[0].last_modified
      : contract?.contractCreatedTs;

  const badge =
    STATUS_BADGE[contract?.status?.toLowerCase() ?? ''] ?? STATUS_BADGE.draft;
  const agentAccess = getAgentAccess(contract?.customProperties);

  const tabs = [
    { key: '0', label: t('dataContractDetails.generalInformation') },
    { key: '1', label: t('dataContractDetails.schema') },
    { key: '2', label: t('dataContractDetails.yamlRepresentation') },
    { key: '3', label: t('dataContractDetails.versionsTab') },
    {
      key: '4',
      label:
        t('dataContractDetails.linkedDataProducts') || 'Linked Data Products',
    },
  ];

  if (roleLoading || isLoading || isLoadingVersions) {
    return (
      <Layout>
        <TopBar />
        <div className="min-h-full flex flex-col gap-6">
          <div className="flex flex-col gap-4">
            <BackButton
              label={t('dataContractDetails.backTitle')}
              onClick={() => router.push('/data-contracts')}
            />
            <PageHeading title={contract?.name ?? ''} className="mb-0" />
          </div>
          <div className="bg-white rounded-[16px] border border-gray-200 min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        </div>
      </Layout>
    );
  }

  if (isSuperAdmin) {
    return (
      <Layout>
        <TopBar />
        <Unauthorized />
      </Layout>
    );
  }

  const notFoundState = (
    <Layout>
      <TopBar />
      <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
        <EmptyState
          variant="flat"
          icon={FileText}
          title={t('dataContractDetails.contractNotFound')}
          description={t('dataContractDetails.contractNotFoundDescription')}
        >
          <BackButton
            label={t('dataContractDetails.backTitle')}
            onClick={() => router.push('/data-contracts')}
          />
        </EmptyState>
      </div>
    </Layout>
  );
  if ((error as any)?.status === 404) {
    return notFoundState;
  }

  if (error || yamlVersionError) {
    return (
      <Layout>
        <TopBar />
        <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
          <ErrorState
            title={t('dataContractDetails.errorLoadingContractDetails')}
            description={t(
              'dataContractDetails.errorLoadingContractDescription'
            )}
            onRetry={refetch}
            retryLabel={t('buttons.retry')}
            onHome={() => router.push('/data-contracts')}
            homeLabel={t('dataContractDetails.backTitle')}
          />
        </div>
      </Layout>
    );
  }

  if (!contract) {
    return notFoundState;
  }

  return (
    <Layout>
      <TopBar />
      {showEditForm ? (
        <EditDataContract
          panelState={showEditForm}
          closePanel={closeEditForm}
          refetch={refetch}
          onSuccess={() => setShowUpdateSuccess(true)}
        />
      ) : (
        <div className="min-h-full flex flex-col gap-6">
          {/* ── Header ── */}
          <div className="flex flex-col gap-4">
            {/* ── Back link ── */}
            <BackButton
              label={t('dataContractDetails.backTitle')}
              onClick={() => router.push('/data-contracts')}
            />

            {/* ── Page header ── */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              {/* Left: title + meta */}
              <div className="flex flex-col gap-3 min-w-0">
                <PageHeading title={contract.name} className="mb-0" />
                <div className="flex items-center gap-3 flex-wrap">
                  <span
                    className="px-2.5 py-0.5 text-xs font-semibold rounded-full border capitalize"
                    style={{
                      backgroundColor: badge.bg,
                      color: badge.text,
                      borderColor: badge.border,
                    }}
                  >
                    {contract.status}
                  </span>
                </div>
              </div>

              {/* Right: action buttons */}
              {isOwner && (
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Button
                    variant="neutral"
                    icon={Edit3}
                    onClick={() => setShowEditForm(true)}
                    data-testid="dc-edit-button"
                  >
                    <span className="hidden sm:inline">
                      {t('buttons.edit')}
                    </span>
                  </Button>
                  <Button
                    variant="outline-danger"
                    icon={Trash2}
                    onClick={openDelete}
                  >
                    <span className="hidden sm:inline">
                      {t('buttons.delete')}
                    </span>
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* ── Stats cards ── */}
          <div className="grid grid-cols-4 gap-4">
            {[
              {
                label: t('dataContractDetails.owner') || 'Owner',
                value: owner?.username ?? '—',
                icon: User,
                accent: 'bg-purple-50 text-purple-500',
              },
              {
                label: t('dataContractDetails.properties'),
                value: schemaProperties.length,
                icon: List,
                accent: 'bg-stat-navy/10 text-stat-navy',
              },
              {
                label: t('dataContractDetails.versions'),
                value: versions.length,
                icon: History,
                accent: 'bg-amber-50 text-amber-600',
              },
              {
                label:
                  t('dataContractDetails.activeConsumers') ||
                  'Active Consumers',
                value: consumerProducts.length,
                icon: Users,
                accent: 'bg-stat-violet/10 text-stat-violet',
              },
            ].map((stat) => (
              <StatCard
                key={stat.label}
                variant="hero"
                label={stat.label}
                value={stat.value}
                icon={stat.icon}
                accent={stat.accent}
              />
            ))}
          </div>

          {/* ── Tab bar (standalone, NOT inside the card) ── */}
          <Tabs tabs={tabs} activeKey={selectedTab} onChange={setSelectedTab} />

          {/* ── Tab content ── */}
          <div className="mt-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                {/* ── General Information ── */}
                {selectedTab === '0' && (
                  <div className="flex flex-col gap-6">
                    {/* Contract Metadata */}
                    <Section
                      title={
                        t('dataContractDetails.contractMetadata') ||
                        'Contract Metadata'
                      }
                    >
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
                            label:
                              t('dataContractDetails.created') || 'Created',
                            value: formatDate(contract.contractCreatedTs),
                          },
                          {
                            label:
                              t('dataContractDetails.lastUpdated') ||
                              'Last Updated',
                            value: formatDate(lastUpdated),
                          },
                          ...(isModuleEnabled('mcp')
                            ? [
                                {
                                  label: t('dataContract.agentAccess.label'),
                                  value: (
                                    <Status
                                      status={
                                        agentAccess === 'allowed'
                                          ? 'enabled'
                                          : 'denied'
                                      }
                                      label={
                                        agentAccess === 'allowed'
                                          ? t(
                                              'dataContract.agentAccess.states.allowed'
                                            )
                                          : t(
                                              'dataContract.agentAccess.states.denied'
                                            )
                                      }
                                    />
                                  ),
                                },
                              ]
                            : []),
                        ].map((field) => (
                          <div
                            key={field.label}
                            className="border border-hairline rounded-[8px] p-4 flex flex-col gap-1"
                          >
                            <span className="text-[12px] font-semibold leading-4 text-muted">
                              {field.label}
                            </span>
                            <span className="text-[14px] font-medium leading-5 text-ink break-all">
                              {field.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    </Section>

                    {/* Status & Ownership — 2 bordered cells */}
                    <Section
                      title={
                        t('dataContractDetails.statusOwnership') ||
                        'Status & Ownership'
                      }
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
                          <span className="text-[12px] font-semibold leading-4 text-muted">
                            {t('dataContractDetails.status')}
                          </span>
                          <span
                            className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 border capitalize w-fit"
                            style={{
                              backgroundColor: badge.bg,
                              color: badge.text,
                              borderColor: badge.border,
                            }}
                          >
                            {contract.status}
                          </span>
                        </div>
                        <div className="border border-hairline rounded-[8px] p-4 flex flex-col gap-2">
                          <span className="text-[12px] font-semibold leading-4 text-muted">
                            {t('dataContractDetails.contractOwner') ||
                              'Contract Owner'}
                          </span>
                          <span className="text-[14px] font-medium leading-5 text-ink">
                            {owner?.username ?? '—'}
                          </span>
                        </div>
                      </div>
                    </Section>

                    {/* Description Details — stacked rows */}
                    <Section
                      title={t('dataContractDetails.descriptionDetails')}
                    >
                      <div className="divide-y divide-hairline">
                        {[
                          {
                            label:
                              t('dataContractDetails.purposeLabel') ||
                              'Purpose',
                            value: contract.description.purpose,
                          },
                          {
                            label:
                              t('dataContractDetails.limitationsLabel') ||
                              'Limitations',
                            value: contract.description.limitations,
                          },
                          {
                            label:
                              t('dataContractDetails.usageLabel') || 'Usage',
                            value: contract.description.usage,
                          },
                        ].map(({ label, value }) => (
                          <div
                            key={label}
                            className="pt-4 pb-4 flex flex-col gap-1.5 last:pb-0 first:pt-0"
                          >
                            <p className="text-xs font-semibold text-muted">
                              {label}
                            </p>
                            <p className="text-[14px] font-medium leading-5 text-ink">
                              {value || '—'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </Section>
                  </div>
                )}

                {/* ── Schema Tab ── */}
                {selectedTab === '1' && (
                  <div className="flex flex-col gap-6">
                    {/* Schema Fields table */}
                    <Section
                      title={
                        t('dataContractDetails.schemaFields') || 'Schema Fields'
                      }
                    >
                      {schemaProperties.length > 0 ? (
                        <div className="border border-hairline rounded-[8px] overflow-hidden">
                          <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-hairline">
                              <thead className="bg-gray-50">
                                <tr>
                                  {[
                                    t('dataContractDetails.columnName'),
                                    t('dataContractDetails.dataType') ||
                                      'Data Type',
                                    t('dataContractDetails.constraints'),
                                  ].map((h) => (
                                    <th
                                      key={h}
                                      className="px-4 py-3 text-left text-[14px] font-medium text-ink whitespace-nowrap"
                                    >
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="bg-white divide-y divide-hairline">
                                {schemaProperties.map(
                                  (
                                    field: Record<string, any>,
                                    index: number
                                  ) => {
                                    const constraintList: string[] =
                                      Array.isArray(field.constraints)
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

                                                  'constraints',
                                                ].includes(k) &&
                                                field[k] === true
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
                                        className="hover:bg-gray-50 transition-colors"
                                      >
                                        {/* Column Name */}
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          <span className="text-[14px] font-semibold text-ink">
                                            {field.name}
                                          </span>
                                        </td>
                                        {/* Data Type */}
                                        <td className="px-4 py-3 whitespace-nowrap">
                                          {field.logicalType ? (
                                            <span className="inline-block text-[12px] font-semibold px-2 py-1 rounded-[4px] bg-blue-100 text-pill-blue leading-4">
                                              {field.logicalType}
                                            </span>
                                          ) : (
                                            <span className="text-[14px] text-muted">
                                              —
                                            </span>
                                          )}
                                        </td>
                                        {/* Constraints */}
                                        <td className="px-4 py-3">
                                          {constraintList.length > 0 ? (
                                            <div className="flex flex-wrap gap-1">
                                              {constraintList.map((c, ci) => (
                                                <span
                                                  key={ci}
                                                  className="inline-block text-[12px] font-semibold px-2 py-1 rounded-[4px] bg-orange-100 text-pill-orange leading-4 whitespace-nowrap"
                                                >
                                                  {c}
                                                </span>
                                              ))}
                                            </div>
                                          ) : (
                                            <span className="text-[14px] text-muted">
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
                        </div>
                      ) : (
                        <div className="border border-hairline rounded-[8px]">
                          <EmptyState
                            variant="flat"
                            icon={Database}
                            title={t('dataContractDetails.noSchemaFields')}
                          />
                        </div>
                      )}
                    </Section>

                    {/* Example Data */}
                    {(contract.schema?.example?.length ?? 0) > 0 && (
                      <Section
                        title={
                          t('dataContractDetails.exampleData') || 'Example Data'
                        }
                      >
                        <div className="border border-hairline rounded-[8px] overflow-hidden">
                          <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-hairline">
                              <thead className="bg-gray-50">
                                <tr>
                                  {schemaProperties.map((prop: any) => (
                                    <th
                                      key={prop.name}
                                      className="px-4 py-3 text-left text-[14px] font-medium text-ink whitespace-nowrap"
                                    >
                                      {prop.name}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="bg-white divide-y divide-hairline">
                                {contract.schema.example.map(
                                  (
                                    row: Record<string, any>,
                                    rowIdx: number
                                  ) => (
                                    <tr
                                      key={rowIdx}
                                      className="hover:bg-gray-50 transition-colors"
                                    >
                                      {schemaProperties.map((prop: any) => (
                                        <td
                                          key={prop.name}
                                          className="px-4 py-3 text-[14px] text-ink whitespace-nowrap"
                                        >
                                          {row[prop.name] ?? '—'}
                                        </td>
                                      ))}
                                    </tr>
                                  )
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </Section>
                    )}

                    {/* Quality Checks */}
                    {(() => {
                      const hasQualityChecks =
                        (contract.schema?.quality?.length ?? 0) > 0 ||
                        schemaProperties.some(
                          (prop: any) => (prop.quality?.length ?? 0) > 0
                        );
                      return (
                        <Section
                          title={
                            <span className="flex items-center gap-2">
                              <Shield className="w-5 h-5 text-primary" />
                              {t(
                                'dataContract.addDataContract.qualityChecksLabel'
                              )}
                            </span>
                          }
                        >
                          {hasQualityChecks ? (
                            <div className="border border-hairline rounded-[8px] overflow-hidden">
                              <div className="overflow-x-auto">
                                <table className="min-w-full divide-y divide-hairline">
                                  <thead className="bg-gray-50">
                                    <tr>
                                      {[
                                        'qualityCheckNameLabel',
                                        'qualityCheckTypeLabel',
                                        'qualityCheckQueryLabel',
                                        'qualityCheckConstraintsLabel',
                                      ].map((key) => (
                                        <th
                                          key={key}
                                          className="px-4 py-3 text-left text-[14px] font-medium text-ink"
                                        >
                                          {t(
                                            `dataContract.addDataContract.${key}`
                                          )}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="bg-white divide-y divide-hairline">
                                    {contract.schema?.quality?.map((qc, qi) => (
                                      <tr
                                        key={`obj-qc-${qi}`}
                                        className="hover:bg-gray-50 transition-colors"
                                      >
                                        <td className="px-4 py-3 text-[14px] text-ink">
                                          {qc.name}
                                        </td>
                                        <td className="px-4 py-3 text-[14px] text-ink">
                                          {contract.schema.name}
                                        </td>
                                        <td className="px-4 py-3 text-[14px] text-ink">
                                          {qc.query}
                                        </td>
                                        <td className="px-4 py-3 text-[14px] text-ink">
                                          {Object.keys(qc)
                                            .filter(
                                              (k) =>
                                                ![
                                                  'name',
                                                  'type',
                                                  'query',
                                                ].includes(k)
                                            )
                                            .map(
                                              (k) =>
                                                `${k}: ${JSON.stringify((qc as any)[k])}`
                                            )
                                            .join(', ') || '—'}
                                        </td>
                                      </tr>
                                    ))}
                                    {schemaProperties.flatMap(
                                      (prop: any, pi: number) =>
                                        prop.quality?.map(
                                          (qc: any, qi: number) => (
                                            <tr
                                              key={`prop-${pi}-qc-${qi}`}
                                              className="hover:bg-gray-50 transition-colors"
                                            >
                                              <td className="px-4 py-3 text-[14px] text-ink">
                                                {qc.name}
                                              </td>
                                              <td className="px-4 py-3 text-[14px] text-ink">
                                                {prop.name}
                                              </td>
                                              <td className="px-4 py-3 text-[14px] text-ink">
                                                {qc.query}
                                              </td>
                                              <td className="px-4 py-3 text-[14px] text-ink">
                                                {Object.keys(qc)
                                                  .filter(
                                                    (k) =>
                                                      ![
                                                        'name',
                                                        'type',
                                                        'query',
                                                      ].includes(k)
                                                  )
                                                  .map(
                                                    (k) =>
                                                      `${k}: ${JSON.stringify((qc as any)[k])}`
                                                  )
                                                  .join(', ') || '—'}
                                              </td>
                                            </tr>
                                          )
                                        )
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          ) : (
                            <div className="border border-hairline rounded-[8px]">
                              <EmptyState
                                variant="flat"
                                icon={Shield}
                                title={t('dataContract.noQualityChecks')}
                              />
                            </div>
                          )}
                        </Section>
                      );
                    })()}
                  </div>
                )}

                {/* ── YAML Tab ── */}
                {selectedTab === '2' && (
                  <Section title={t('dataContractDetails.yamlRepresentation')}>
                    <YamlPreview
                      content={yamlRepresentation}
                      title="Data Contract YAML"
                    />
                  </Section>
                )}

                {/* ── Versions Tab ── */}
                {selectedTab === '3' && (
                  <Section
                    title={t('dataContractDetails.versionHistory')}
                    action={
                      <span className="text-[14px] font-semibold text-primary">
                        {versions.length}{' '}
                        {t('dataContractDetails.totalVersions') ||
                          'Total Versions'}
                      </span>
                    }
                  >
                    {versions.length > 0 ? (
                      <>
                        {/* Version cards — newest first (index 0 = current) */}
                        <div className="flex flex-col gap-4">
                          {versions.map((version: Version, revIdx: number) => {
                            const isCurrent =
                              version.is_latest === 'true' || revIdx === 0;
                            const versionLabel =
                              version.version_id ?? `v${revIdx + 1}`;
                            const isNotCurrent = !isCurrent;
                            return (
                              <div
                                key={version.version_id}
                                className="rounded-[8px] p-5 flex flex-col gap-3"
                                style={{
                                  background: isCurrent
                                    ? 'rgba(0,141,93,0.05)'
                                    : '#ffffff',
                                  border: `1px solid ${isCurrent ? 'rgb(var(--color-primary))' : '#EBE6E8'}`,
                                  boxShadow: isCurrent
                                    ? '0px 4px 6px -1px rgba(0,0,0,0.1), 0px 2px 4px -2px rgba(0,0,0,0.1)'
                                    : 'none',
                                }}
                              >
                                {/* Top row: version + badge | size */}
                                <div className="flex items-start justify-between">
                                  <div className="flex flex-col gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[16px] font-bold leading-6 text-ink">
                                        {versionLabel}
                                      </span>
                                      {isCurrent ? (
                                        <span className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 bg-green-100 text-primary">
                                          {t('dataContractDetails.current')}
                                        </span>
                                      ) : (
                                        <span className="text-[12px] font-semibold leading-4 rounded-full px-3 py-1 bg-gray-100 text-slate-800">
                                          {t('dataContractDetails.previous') ||
                                            'Previous'}
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[14px] leading-5 text-muted">
                                      {t('dataContractDetails.released') ||
                                        'Released'}
                                      : {formatDateTime(version.last_modified)}
                                    </span>
                                  </div>
                                  <span className="text-[14px] font-medium leading-5 text-ink">
                                    {version.size != null
                                      ? `${version.size} bytes`
                                      : '—'}
                                  </span>
                                </div>

                                {/* Divider + actions row */}
                                <div className="border-t border-hairline pt-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    {/* View Diff — available for all but the oldest version */}
                                    {revIdx < versions.length - 1 && (
                                      <Button
                                        variant="neutral"
                                        size="sm"
                                        icon={Eye}
                                        onClick={() => {
                                          setSelectedVersionId(
                                            version.version_id
                                          );
                                          setShowDifferenceViewer(true);
                                        }}
                                      >
                                        {t('dataContractDetails.viewDiff')}
                                      </Button>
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
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          {[
                            {
                              label:
                                t('dataContractDetails.currentVersion') ||
                                'Current Version',
                              value: contract.version,
                              icon: Tag,
                              accent: 'bg-primary/10 text-primary',
                            },
                            {
                              label:
                                t('dataContractDetails.totalVersions') ||
                                'Total Versions',
                              value: versions.length,
                              icon: History,
                              accent: 'bg-stat-navy/10 text-stat-navy',
                            },
                            {
                              label:
                                t('dataContractDetails.lastUpdated') ||
                                'Last Updated',
                              value: formatDate(versions[0]?.last_modified),
                              icon: Calendar,
                              accent: 'bg-amber-50 text-amber-600',
                            },
                          ].map((stat) => (
                            <StatCard
                              key={stat.label}
                              variant="hero"
                              label={stat.label}
                              value={stat.value}
                              icon={stat.icon}
                              accent={stat.accent}
                            />
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="border border-hairline rounded-[8px]">
                        <EmptyState
                          variant="flat"
                          icon={History}
                          title={t('dataContractDetails.noVersionsAvailable')}
                        />
                      </div>
                    )}

                    {isLoadingYamlVersion && (
                      <div className="flex items-center justify-center py-4">
                        <InlineLoader
                          label={t('dataContractDetails.loadingYaml')}
                        />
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
                  </Section>
                )}

                {/* ── Linked Data Products Tab ── */}
                {selectedTab === '4' &&
                  (() => {
                    const running = consumerProducts.filter((p: any) => {
                      const at = (p.access_type ?? '').toLowerCase();
                      return at === 'public' || at === 'teamonly';
                    }).length;
                    const stoppedOrError = consumerProducts.filter(
                      (p: any) =>
                        (p.access_type ?? '').toLowerCase() === 'private'
                    ).length;

                    return (
                      <Section
                        title={
                          t('dataContractDetails.linkedDataProducts') ||
                          'Linked Data Products'
                        }
                      >
                        {/* Subtitle */}
                        <p className="text-[14px] leading-5 text-muted -mt-2">
                          {t(
                            'dataContractDetails.linkedDataProductsSubtitle'
                          ) || 'Data products linked to this data contract.'}
                        </p>

                        {/* Mini-stats row */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          {[
                            {
                              label:
                                t('dataContractDetails.totalDataProducts') ||
                                'Total Data Products',
                              value: consumerProducts.length,
                              icon: Database,
                              accent: 'bg-primary/10 text-primary',
                            },
                            {
                              label:
                                t('dataContractDetails.running') || 'Running',
                              value: running,
                              icon: PlayCircle,
                              accent: 'bg-emerald-50 text-emerald-600',
                            },
                            {
                              label:
                                t('dataContractDetails.stoppedError') ||
                                'Stopped / Error',
                              value: stoppedOrError,
                              icon: AlertTriangle,
                              accent: 'bg-red-50 text-red-600',
                            },
                          ].map((stat) => (
                            <StatCard
                              key={stat.label}
                              variant="hero"
                              label={stat.label}
                              value={stat.value}
                              icon={stat.icon}
                              accent={stat.accent}
                            />
                          ))}
                        </div>

                        {/* Table */}
                        {consumerProducts.length > 0 ? (
                          <div className="border border-hairline rounded-[8px] overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="min-w-full">
                                {/* Header */}
                                <thead>
                                  <tr className="bg-gray-50 border-b border-hairline">
                                    {[
                                      t('dataContractDetails.dataProduct') ||
                                        'Data Product',
                                      t('dataContractDetails.pipeline') ||
                                        'Pipeline',
                                      t('dataContractDetails.status'),
                                      t('dataContractDetails.lastRun') ||
                                        'Last Run',
                                      t('dataContractDetails.version') ||
                                        'Version',
                                    ].map((h) => (
                                      <th
                                        key={h}
                                        className="px-4 py-3 text-left text-[14px] font-medium text-ink whitespace-nowrap"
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
                                      const ownerMember =
                                        product.team?.members?.find(
                                          (m: any) => m.role === 'owner'
                                        );
                                      const ownerName =
                                        ownerMember?.name ??
                                        product.team?.name ??
                                        '—';
                                      return (
                                        <tr
                                          key={product.id}
                                          className="border-b border-hairline"
                                          style={{
                                            background:
                                              idx % 2 === 0
                                                ? '#ffffff'
                                                : '#f9fafb',
                                          }}
                                        >
                                          {/* Data Product: name + owner */}
                                          <td
                                            className="px-4 py-3"
                                            style={{ minWidth: 220 }}
                                          >
                                            <span className="block text-[13px] font-semibold text-ink leading-5">
                                              {product.name}
                                            </span>
                                            <span className="block text-[11px] text-muted leading-4 mt-0.5 whitespace-nowrap">
                                              Owner: {ownerName}
                                            </span>
                                          </td>
                                          {/* Pipeline */}
                                          <td
                                            className="px-4 py-3"
                                            style={{ minWidth: 160 }}
                                          >
                                            <span className="text-[12px] text-muted leading-5">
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
                                                      color:
                                                        'rgb(var(--color-primary))',
                                                    }
                                              }
                                            >
                                              {statusLabel}
                                            </span>
                                          </td>
                                          {/* Last Run */}
                                          <td
                                            className="px-4 py-3 text-[12px] text-muted whitespace-nowrap"
                                            style={{ minWidth: 100 }}
                                          >
                                            {formatDate(product.last_update)}
                                          </td>
                                          {/* Version badge */}
                                          <td
                                            className="px-4 py-3"
                                            style={{ minWidth: 80 }}
                                          >
                                            {product.version ? (
                                              <span className="inline-flex items-center h-[22px] px-2 rounded-full text-[11px] font-semibold bg-green-50 text-primary whitespace-nowrap">
                                                {product.version.startsWith('v')
                                                  ? product.version
                                                  : `v${product.version}`}
                                              </span>
                                            ) : (
                                              <span className="text-[12px] text-muted">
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
                          </div>
                        ) : (
                          <div className="border border-hairline rounded-[8px]">
                            <EmptyState
                              variant="flat"
                              icon={Package}
                              title={t(
                                'dataContractDetails.noLinkedDataProducts'
                              )}
                            />
                          </div>
                        )}
                      </Section>
                    );
                  })()}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* ── Delete confirmation dialog ── */}
      {showDeleteConfirmation && (
        <ConfirmationModal
          variant="danger"
          zIndexClassName="z-[10000]"
          title={t('dataContract.deleteDataContract.confirmDel')}
          detail={contract?.name}
          warning={
            <>
              {t('dataContract.deleteDataContract.textDel')}{' '}
              {t('dataContract.deleteDataContract.cannotUndo')}
            </>
          }
          requireConfirmationText={t(
            'dataContract.deleteDataContract.confirmWord'
          )}
          confirmationPrompt={
            <>
              {t('dataContract.deleteDataContract.typeToConfirm')}{' '}
              <span className="font-semibold text-gray-700">
                &quot;{t('dataContract.deleteDataContract.confirmWord')}&quot;
              </span>{' '}
              {t('dataContract.deleteDataContract.toConfirm')}
            </>
          }
          confirmationPlaceholder={t(
            'dataContract.deleteDataContract.confirmWord'
          )}
          confirmationMismatch={t(
            'dataContract.deleteDataContract.nameMismatch'
          )}
          confirmLabel={t('dataContract.deleteDataContract.deleteButton')}
          cancelLabel={t('buttons.cancel')}
          onConfirm={handleDelete}
          onClose={closeDelete}
        />
      )}

      {showUpdateSuccess && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t('dataContract.actionSuccess.update')}
          message={t('dataContract.editDataContract.successMessage')}
          confirmLabel={t('buttons.close')}
          onClose={() => setShowUpdateSuccess(false)}
        />
      )}
    </Layout>
  );
}
