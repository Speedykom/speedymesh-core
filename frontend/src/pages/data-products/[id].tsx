import {
  Table,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableBody,
  TableCell,
} from '@tremor/react';
import {
  CalendarDays,
  Clock,
  Database,
  Edit3,
  Eye,
  HardDrive,
  KeyRound,
  Layers,
  Lock,
  Package,
  Share2,
  Tag,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import Layout from '@/common/components/layout/Layout';
import { BackButton } from '@/common/components/ui/BackButton';
import Tabs, { type TabItem } from '@/common/components/ui/Tabs';
import { isModuleEnabled } from '@/common/utils/modules';
import { useCallback, useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import GeneralDataProducts from '@/modules/data-product/components/DataProductsView/GeneralDataProductsTab';
import { useTranslation } from 'react-i18next';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import GovernanceDataProductsTab from '@/modules/data-product/components/DataProductsView/GovernanceDataProductsTab';
import InputPorts from '@/modules/data-product/components/DataProductsView/InputPorts';
import OutputPorts from '@/modules/data-product/components/DataProductsView/OutputPorts';
import AuditTrail from '@/modules/data-product/components/DataProductsView/AuditTrail';
import ExecutionHistory from '@/modules/data-product/components/DataProductsView/ExecutionHistory';
import ValidationTab from '@/modules/data-product/components/DataProductsView/ValidationTab';
import Charts from '@/modules/process/components/StepperElements/Charts';
import DataProductLineage from '@/modules/data-product/components/DataProductsView/DataProductLineage';
import {
  useGetDataProductPermissionsByIdQuery,
  useGetDataProductQuery,
  useGetDataProductHasDataQuery,
  useGetDataProductPreviewQuery,
} from '@/modules/data-product/data-product';
import {
  useGetProcessQuery,
  useGetDagByIdQuery,
  useGetDatasourceInfoQuery,
} from '@/modules/process/process';
import { useGetUserRolesQuery } from '@modules/user/user';
import type { DagDetails } from '@/modules/process/interface';
import { Delete } from '@/modules/data-product/views/delete';
import { motion, AnimatePresence } from 'framer-motion';
import TopBar from '@/common/components/layout/TopBar';
import PageHeading from '@/common/components/ui/PageHeading';
import { Loading } from '@/common/components/ui/Loading';
import { PageLoader } from '@/common/components/ui/PageLoader';
import { StatCard } from '@/common/components/ui/StatCard';
import ShareDataProductModal from '@/modules/data-product/components/ShareDataProduct';
import EditDataProduct from '@/modules/data-product/views/edit';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { DataProductScope, TeamMember } from '@/modules/data-product/interface';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import { useSetLastBreadcrumb } from '@/common/hooks/use-breadcrumbs';
import { useGetRealmRoleOfUserQuery } from '@/modules/admin/admin';
import { Unauthorized } from '@/common/components/ui/Unauth';
import getConfig from 'next/config';
import { DATA_PRODUCT_TAB_QUERY_VALUES } from '@/common/constants/notificationTargets';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { usePermission } from '@/common/hooks/use-permission';
import { ErrorState } from '@/common/components/ui/ErrorState';

const { publicRuntimeConfig } = getConfig();

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
function DataProductPreviewTab({
  dataProductId,
  hideMeta,
}: {
  dataProductId: string;
  hideMeta?: boolean;
}) {
  const { data, isLoading, error } = useGetDataProductPreviewQuery({
    id: dataProductId,
  });
  const { t } = useTranslation();

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-24">
        <PageLoader />
      </div>
    );
  if (error) {
    const detail = (error as any)?.data?.error ?? (error as any)?.error;
    return (
      <ErrorState
        title={t('dataProductDetails.errorLoadingPreview')}
        description={typeof detail === 'string' ? detail : undefined}
      />
    );
  }
  if (!data || !data.rows || data.rows.length === 0)
    return (
      <EmptyState
        variant="flat"
        icon={Database}
        title={t('dataProductDetails.noDataToPreview')}
      />
    );

  return (
    <div className="mt-2">
      {!hideMeta && (
        <p className="text-xs text-gray-600 mb-2">
          {t('dataProductDetails.previewMeta') ||
            'Showing first 10 rows (masked where sensitive).'}
        </p>
      )}
      <div
        className="overflow-auto max-h-[60vh] border rounded-md bg-white text-black"
        data-testid="preview-table"
      >
        <Table className="bg-white">
          <TableHead className="bg-gray-100">
            <TableRow>
              {data.columns.map((col: any) => (
                <TableHeaderCell
                  key={col.name}
                  className="text-xs font-semibold text-black"
                >
                  <div className="flex flex-col">
                    <span>{col.name}</span>
                    <span className="text-[10px] text-gray-500">
                      {col.dtype}
                    </span>
                  </div>
                </TableHeaderCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody className="bg-white">
            {data.rows.map((row: any, idx: any) => (
              <TableRow key={idx} className="bg-white">
                {data.columns.map((col: any) => (
                  <TableCell key={col.name} className="text-xs text-black">
                    {String(row[col.name])}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export type TabId =
  | 'general'
  | 'inputPorts'
  | 'outputPorts'
  | 'data'
  | 'execution'
  | 'charts'
  | 'validation'
  | 'lineage'
  | 'auditTrail'
  | 'governance';

export default function DataProductDetailsPage() {
  const router = useRouter();
  const { id } = router.query;
  const [activeTab, setActiveTab] = useState<TabId>('general');
  const { t } = useTranslation();
  const [isAccessManagementDialogOpen, setIsAccessManagementDialogOpen] =
    useState<boolean>(false);
  const [isShareUIVisible, setIsShareUIVisible] = useState<boolean>(false);
  const [isEditOpen, setIsEditOpen] = useState<boolean>(false);
  const [successAction, setSuccessAction] = useState<'update' | null>(null);

  const productId = Array.isArray(id) ? id[0] : id;
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  const { data: hasDataResp, isLoading: hasDataLoading } =
    useGetDataProductHasDataQuery(
      { dataProductId: productId || '' },
      { skip: !productId }
    );

  const [deleteTarget, setDeleteTarget] = useState<{
    productId: string;
    dagId: string;
  } | null>(null);

  const showDataProductDeleteConfirmModal = (
    productId: string,
    dagId: string
  ) => setDeleteTarget({ productId, dagId });

  const {
    data: dataProduct,
    error: productError,
    isLoading: productLoading,
    refetch: refetchProduct,
  } = useGetDataProductQuery(productId || '', {
    skip: !productId,
  });

  const { data: processResponse } = useGetProcessQuery(dataProduct?.name);
  const process = (processResponse?.dags as DagDetails[])?.find(
    (dag) => dag.dag_id === dataProduct?.name
  );

  useSetLastBreadcrumb(dataProduct?.name);

  const { data: dagData } = useGetDagByIdQuery(dataProduct?.name ?? '', {
    skip: !dataProduct?.name,
  });
  const scheduleInterval = dagData?.schedule_interval?.value;
  const formattedNextExecution =
    dagData?.next_dagrun === null || dagData?.next_dagrun === undefined
      ? t('dataProductDetails.nextExecutionOnceText')
      : new Date(dagData.next_dagrun).toLocaleDateString();

  const { data: datasourceInfo, isLoading: dsInfoLoading } =
    useGetDatasourceInfoQuery(dataProduct?.name ?? '', {
      skip: !dataProduct?.name,
    });
  const dsInfo = datasourceInfo as any;

  const {
    isLoading: rolesLoading,
    isError: rolesError,
    refetch: refetchRoles,
  } = useGetUserRolesQuery();

  const {
    data: permissionData,
    error: permissionError,
    isLoading: permissionLoading,
    refetch: refetchPermissions,
  } = useGetDataProductPermissionsByIdQuery(productId || '', {
    skip: !productId,
  });

  const hasPermission = (scope: DataProductScope) => {
    return permissionData?.scopes?.includes(scope);
  };

  const isOwner = () => hasPermission(DataProductScope.own);
  const isEditor = () => hasPermission(DataProductScope.edit);
  const isConsumer = () => hasPermission(DataProductScope.consume);

  const isPublic = dataProduct?.access_type === 'public';
  const isPrivate = dataProduct?.access_type === 'private';
  const isTeamOnly = dataProduct?.access_type === 'teamonly';

  const { data: myRequestsData, refetch: refetchMyAccessRequests } =
    useGetMyAccessRequestsQuery();
  const { data: roleData, isLoading: roleLoading } =
    useGetRealmRoleOfUserQuery();
  const isSuperAdmin = roleData?.user_data.role === 'super_admin';
  const existingRequest = myRequestsData?.requests?.find(
    (r) =>
      r.resource.id === productId &&
      (r.status === 'PENDING' || r.status === 'APPROVED')
  );

  const dataTabVisible =
    isOwner() ||
    isEditor() ||
    isConsumer() ||
    Boolean(dataProduct?.enable_preview && isPublic);

  const handleShareExternally = () => {
    setIsShareUIVisible(!isShareUIVisible);
  };

  const handleHideShareUI = () => {
    setIsShareUIVisible(false);
  };

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
    const nextQuery = { ...router.query };
    if (tab === 'governance') {
      nextQuery.tab = DATA_PRODUCT_TAB_QUERY_VALUES.governance;
    } else if (nextQuery.tab) {
      delete nextQuery.tab;
      router.replace(
        { pathname: router.pathname, query: nextQuery },
        undefined,
        { shallow: true }
      );
      return;
    } else {
      return;
    }
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, {
      shallow: true,
    });
  };

  const { hasPermission: hasOrgScopePermission } = usePermission();

  useEffect(() => {
    if (productError?.status === 404 || productError?.status === 401) {
  const backToList = useCallback(
    () =>
      router.push(
        router.query.from === 'catalog' ? '/data-catalog' : '/data-products'
      ),
    [router]
  );

  useEffect(() => {
    if (productError?.status === 401) {
      backToList();
    }
  }, [productError, backToList]);

  useEffect(() => {
    const canViewGovernance =
      permissionData?.scopes?.includes(DataProductScope.own) ||
      permissionData?.scopes?.includes(DataProductScope.edit);
    if (
      router.query.tab === DATA_PRODUCT_TAB_QUERY_VALUES.governance &&
      canViewGovernance
    ) {
      setActiveTab('governance');
    }
  }, [router.query.tab, permissionData]);

  if (roleLoading) return null;

  if (isSuperAdmin) {
    return (
      <Layout>
        <TopBar />
        <Unauthorized />
      </Layout>
    );
  }

  if (productLoading) {
    return <Loading />;
  }

  const notFoundState = (
    <Layout>
      <TopBar />
      <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
        <EmptyState
          variant="flat"
          icon={Package}
          title={t('dataProductDetails.productNotFound')}
          description={t('dataProductDetails.productNotFoundDescription')}
        >
          <BackButton label={t('dataProduct.backTitle')} onClick={backToList} />
        </EmptyState>
      </div>
    </Layout>
  );

  if ((productError as any)?.status === 404) {
    return notFoundState;
  }

  if (productError) {
    return (
      <Layout>
        <TopBar />
        <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
          <ErrorState
            title={t('dataProductDetails.errorLoadingProductDetails')}
            description={t('dataProductDetails.errorLoadingProductDescription')}
            onRetry={refetchProduct}
            retryLabel={t('common.retry')}
            onHome={backToList}
            homeLabel={t('dataProduct.backTitle')}
          />
        </div>
      </Layout>
    );
  }

  if (!dataProduct) {
    return notFoundState;
  }

  if (!hasOrgScopePermission('data-product:read')) {
    return (
      <Layout>
        <Unauthorized />
      </Layout>
    );
  }

  if (rolesLoading || permissionLoading) return <Loading />;
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-gray-600">Loading...</div>
        </div>
      </Layout>
    );
  }
  if (rolesLoading || permissionLoading) return <Loading />;
  if (rolesError || permissionError) {
    return (
      <Layout>
        <TopBar />
        <div className="flex justify-center items-center min-h-[calc(100vh_-_6rem)] sm:min-h-[calc(100vh_-_7rem)] lg:min-h-[calc(100vh_-_10rem)]">
          <ErrorState
            title={t('dataProductDetails.errorLoadingPermissions')}
            description={t(
              'dataProductDetails.errorLoadingPermissionsDescription'
            )}
            onRetry={() => {
              refetchRoles();
              refetchPermissions();
            }}
            retryLabel={t('common.retry')}
            onHome={backToList}
            homeLabel={t('dataProduct.backTitle')}
          />
        </div>
      </Layout>
    );
  }

  const ownerName =
    dataProduct.team?.members?.find((m: TeamMember) => m.role === 'owner')
      ?.name ?? t('common.notSet');

  const tab = (key: TabId, label: string): TabItem<TabId> => ({ key, label });

  const tabItems: TabItem<TabId>[] = [
    // Visible to all roles
    tab('general', t('dataProductDetails.firstTabGeneral')),
    tab('inputPorts', t('dataProductDetails.firstTabInputPorts')),
    tab('outputPorts', t('dataProductDetails.firstTabOutputPorts')),
    // Data tab: consumers+ and public viewers with preview enabled
    ...(dataTabVisible
      ? [tab('data', t('dataProductDetails.firstTabData'))]
      : []),
    // Consumer and above
    ...(isOwner() || isEditor() || isConsumer()
      ? [
          tab('execution', t('dataProductDetails.secondTabExecution')),
          ...(isModuleEnabled('charts')
            ? [tab('charts', t('dataProductDetails.secondTabChart'))]
            : []),
          tab(
            'validation',
            t('dataProductDetails.fourthCardDataContractLabel')
          ),
        ]
      : []),
    // Visible to all roles
    tab('lineage', t('dataProductDetails.secondTabLineage')),
    // Editor and above
    ...(isOwner() || isEditor()
      ? [
          tab('auditTrail', t('dataProductDetails.firstTabAuditTrail')),
          tab('governance', t('dataProductDetails.firstTabGovernance')),
        ]
      : []),
  ];

  return (
    <Layout>
      <TopBar />
      <RequestAccessModal
        product={isAccessManagementDialogOpen ? dataProduct : null}
        onClose={() => setIsAccessManagementDialogOpen(false)}
        onSuccess={refetchMyAccessRequests}
      />

      <div className="flex flex-col gap-6 min-w-0 w-full">
        {/* Header */}
        <div className="flex flex-col gap-4">
          {/* Breadcrumb */}
          <BackButton label={t('dataProduct.backTitle')} onClick={backToList} />

          {/* Title + meta (left) · Action buttons (right) */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex flex-col gap-3 min-w-0">
              <PageHeading title={dataProduct.name} className="mb-0" />
              <div className="flex items-center gap-2 flex-wrap">
                {isPublic && (
                  <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-green-50 text-green-700 border border-green-200">
                    {t('accessType.public')}
                  </span>
                )}
                {isPrivate && (
                  <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-red-50 text-red-700 border border-red-200">
                    {t('accessType.private')}
                  </span>
                )}
                {isTeamOnly && (
                  <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    {t('accessType.teamOnly')}
                  </span>
                )}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2 shrink-0">
              {(isOwner() || isEditor()) && (
                <div className="relative">
                  <button
                    ref={shareButtonRef}
                    data-share-button
                    onClick={handleShareExternally}
                    className="flex items-center gap-2 h-9 px-3 border border-[#EBE6E8] rounded-md bg-white text-sm font-medium text-[#0b0b0b] shadow-sm hover:bg-gray-50 transition-colors duration-200"
                  >
                    <Share2 className="h-4 w-4" />
                    {t('dataProduct.share.title')}
                  </button>
                  <ShareDataProductModal
                    isOpen={isShareUIVisible}
                    onClose={handleHideShareUI}
                    dataProduct={dataProduct}
                    buttonRef={shareButtonRef}
                    dataProductId={productId as string}
                    ownerId={
                      dataProduct.team?.members?.find(
                        (m: TeamMember) => m.role === 'owner'
                      )?.id
                    }
                  />
                </div>
              )}

              {(isOwner() || isEditor()) && (
                <button
                  onClick={() => setIsEditOpen(true)}
                  className="flex items-center gap-2 h-9 px-3 border border-[#EBE6E8] rounded-md bg-white text-sm font-medium text-[#0b0b0b] shadow-sm hover:bg-gray-50 transition-colors duration-200"
                  title={t('dataProductDetails.editButton')}
                >
                  <Edit3 className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {t('dataProductDetails.editButton')}
                  </span>
                </button>
              )}

              {isOwner() && (
                <button
                  onClick={() =>
                    showDataProductDeleteConfirmModal(
                      productId ? productId : '',
                      dataProduct.name
                    )
                  }
                  className="flex items-center gap-2 h-9 px-3 border border-[#EBE6E8] rounded-md bg-white text-sm font-medium text-[#e7000b] shadow-sm hover:bg-red-50 transition-colors duration-200"
                >
                  <Trash2 className="h-4 w-4" />
                  {t('dataProductDetails.deleteButton')}
                </button>
              )}

              {(isOwner() || isEditor()) && dataProduct && (
                <EditDataProduct
                  isOpen={isEditOpen}
                  onClose={() => setIsEditOpen(false)}
                  formDataInput={dataProduct}
                  onSuccess={() => setSuccessAction('update')}
                />
              )}

              {successAction && (
                <ConfirmationModal
                  variant="success"
                  solidIcon
                  title={t(`dataProduct.actionSuccess.${successAction}`)}
                  message={t(
                    `dataProduct.actionSuccess.${successAction}Message`
                  )}
                  confirmLabel={t('dataProduct.actionSuccess.close')}
                  onClose={() => setSuccessAction(null)}
                />
              )}
            </div>
          </div>
        </div>

        {/* Access status banner — color tracks the current request state */}
        {isPublic && !isOwner() && !isEditor() && !isConsumer() && (
          <div
            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-5 py-3.5 rounded-xl border transition-colors duration-300 ${
              existingRequest?.status === 'PENDING'
                ? 'bg-orange-50 border-orange-200'
                : existingRequest?.status === 'APPROVED'
                  ? 'bg-green-50/50 border-green-200/60'
                  : 'bg-primary/[0.05] border-primary/20'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  existingRequest?.status === 'PENDING'
                    ? 'bg-orange-100'
                    : existingRequest?.status === 'APPROVED'
                      ? 'bg-green-100/80'
                      : 'bg-primary/10'
                }`}
              >
                {existingRequest?.status === 'PENDING' ? (
                  <Clock className="w-4 h-4 text-orange-600" />
                ) : existingRequest?.status === 'APPROVED' ? (
                  <Eye className="w-4 h-4 text-green-600" />
                ) : dataProduct?.enable_preview ? (
                  <Eye className="w-4 h-4 text-primary" />
                ) : (
                  <Lock className="w-4 h-4 text-primary" />
                )}
              </div>
              <div className="min-w-0">
                <p
                  className={`text-sm font-semibold ${
                    existingRequest?.status === 'PENDING'
                      ? 'text-orange-700'
                      : existingRequest?.status === 'APPROVED'
                        ? 'text-green-800'
                        : 'text-primary-700'
                  }`}
                >
                  {dataProduct?.enable_preview
                    ? t('accessManagement.previewAccessTitle') ||
                      'Preview access'
                    : t('accessManagement.noAccessTitle') || 'Access required'}
                </p>
                <p
                  className={`text-xs mt-0.5 ${
                    existingRequest?.status === 'PENDING'
                      ? 'text-orange-600'
                      : existingRequest?.status === 'APPROVED'
                        ? 'text-green-600'
                        : 'text-primary-hover'
                  }`}
                >
                  {dataProduct?.enable_preview
                    ? t('accessManagement.previewAccessDesc') ||
                      'You can browse the data preview. Request full access to unlock execution history, charts, and more.'
                    : t('accessManagement.noAccessDesc') ||
                      "Request access to explore this data product's full capabilities."}
                </p>
              </div>
            </div>
            <div className="shrink-0">
              {existingRequest?.status === 'PENDING' ? (
                <span className="flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-orange-50 text-orange-600 border border-orange-200">
                  <Clock className="w-4 h-4" />
                  {t('accessManagement.requestPending')}
                </span>
              ) : existingRequest?.status === 'APPROVED' ? (
                <span className="flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-green-100 text-green-800 border border-green-300/70">
                  {t('accessManagement.accessGranted')}
                </span>
              ) : (
                <button
                  onClick={() => setIsAccessManagementDialogOpen(true)}
                  className="flex items-center gap-2 h-9 px-4 text-sm font-medium rounded-lg bg-primary text-white hover:bg-primary-hover transition-colors duration-200"
                >
                  <KeyRound className="w-4 h-4" />
                  {t('accessManagement.requestAccessBtn')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Summary stat bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard
            variant="hero"
            label={t('dataProductDetails.firstCardOwnerLabel')}
            value={ownerName}
            icon={User}
            accent="bg-purple-50 text-purple-500"
          />
          <StatCard
            variant="hero"
            label={t('dataProductDetails.thirdCardTotalConsumersLabel')}
            value={dataProduct.consumers}
            icon={Users}
            accent="bg-blue-50 text-blue-500"
          />
          <StatCard
            variant="hero"
            label={t('dataProductDetails.secondCardScheduleIntervalLabel')}
            value={<span className="font-mono">{scheduleInterval ?? '—'}</span>}
            icon={Clock}
            accent="bg-amber-50 text-amber-500"
          />
          <StatCard
            variant="hero"
            label={t('dataProductDetails.secondCardNextExecutionLabel')}
            value={formattedNextExecution}
            icon={CalendarDays}
            accent="bg-primary/10 text-primary"
          />
        </div>

        {/* Data model cards */}
        {dsInfoLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                className="bg-white border border-[#EBE6E8] rounded-xl px-5 py-4 flex flex-col gap-3 animate-pulse"
              >
                <div className="w-8 h-8 bg-gray-100 rounded-lg" />
                <div>
                  <div className="h-2.5 w-16 bg-gray-200 rounded mb-2" />
                  <div className="h-4 w-24 bg-gray-200 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : dsInfo ? (
          <>
            {/* Segments · Total Size · Created At */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <StatCard
                variant="hero"
                label={t('analyticsDataModel.segmentCount') || 'Segments'}
                value={dsInfo.segments_count ?? '—'}
                icon={Layers}
                accent="bg-indigo-50 text-indigo-500"
              />
              <StatCard
                variant="hero"
                label={t('analyticsDataModel.totalSize') || 'Total Size'}
                value={
                  dsInfo.total_size != null
                    ? formatBytes(dsInfo.total_size)
                    : '—'
                }
                icon={HardDrive}
                accent="bg-orange-50 text-orange-500"
              />
              <StatCard
                variant="hero"
                label={t('analyticsDataModel.createdAt') || 'Created At'}
                value={dsInfo.properties?.created ?? '—'}
                icon={Database}
                accent="bg-green-50 text-green-600"
              />
            </div>

            {/* Dimensions — full-width card */}
            <div className="bg-white border border-[#EBE6E8] rounded-xl px-5 py-4 flex flex-col gap-3 shadow-sm">
              <div className="w-8 h-8 bg-rose-50 rounded-lg flex items-center justify-center">
                <Tag className="w-4 h-4 text-rose-500" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#717171] uppercase tracking-wide mb-2">
                  {t('analyticsDataModel.dimensions') || 'Dimensions'}
                </p>
                {Array.isArray(dsInfo.last_segment?.dimensions) &&
                dsInfo.last_segment.dimensions.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {dsInfo.last_segment.dimensions.map((dim: string) => (
                      <span
                        key={dim}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium bg-gray-50 border border-[#EBE6E8] text-[#0b0b0b]"
                      >
                        {dim}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[15px] font-semibold text-[#0b0b0b]">—</p>
                )}
              </div>
            </div>
          </>
        ) : null}

        {/* Unified tab bar
            Access control matrix:
              Viewer  (no role, public product):   General · Input Ports · Output Ports
              Viewer  (enable_preview=true):       + Data
              Consumer:                            + Data · Execution · Charts · Validation
              Editor:                              + Audit Trail · Governance
              Owner:                               (same as Editor) */}
        <Tabs
          tabs={tabItems}
          activeKey={activeTab}
          onChange={handleTabChange}
          className="mb-0"
        />

        {/* Tab content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === 'general' && (
              <GeneralDataProducts dataProduct={dataProduct} />
            )}
            {activeTab === 'inputPorts' && (
              <InputPorts dataProduct={dataProduct} />
            )}
            {activeTab === 'outputPorts' && (
              <OutputPorts dataProduct={dataProduct} />
            )}
            {activeTab === 'data' &&
              dataTabVisible &&
              (isOwner() || isEditor() || isConsumer() ? (
                hasDataLoading ? (
                  <div className="bg-white rounded-lg border border-[#EBE6E8] overflow-hidden min-h-[463px] flex items-center justify-center">
                    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : hasDataResp?.has_data ? (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-gray-500">
                        {t('dataProductDetails.previewMeta') ||
                          'Showing first 10 rows (masked where sensitive).'}
                      </p>
                    </div>
                    <DataProductPreviewTab
                      dataProductId={productId as string}
                      hideMeta
                    />
                  </div>
                ) : (
                  <EmptyState
                    icon={Database}
                    title={
                      t('dataProductDetails.dataTabEmptyTitle') ||
                      'No Data Available'
                    }
                    description={
                      t('dataProductDetails.dataTabEmptyDesc') ||
                      'Data will appear here once the pipeline has run and records have been ingested into this data product.'
                    }
                  />
                )
              ) : (
                <DataProductPreviewTab dataProductId={productId as string} />
              ))}
            {activeTab === 'execution' &&
              (isOwner() || isEditor() || isConsumer()) && (
                <ExecutionHistory dagId={dataProduct.name} />
              )}
            {activeTab === 'charts' &&
              isModuleEnabled('charts') &&
              (isOwner() || isEditor() || isConsumer()) && (
                <Charts
                  createChartUrl={process?.dataset_url ?? null}
                  dagId={dataProduct.name}
                />
              )}
            {activeTab === 'validation' &&
              (isOwner() || isEditor() || isConsumer()) && (
                <ValidationTab dataProductId={productId as string} />
              )}
            {activeTab === 'lineage' && (
              <DataProductLineage
                dataProductId={productId}
                dataProductName={dataProduct.name}
              />
            )}
            {activeTab === 'auditTrail' && (isOwner() || isEditor()) && (
              <AuditTrail dataProduct={dataProduct} />
            )}
            {activeTab === 'governance' && (isOwner() || isEditor()) && (
              <GovernanceDataProductsTab dpId={dataProduct.id} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {deleteTarget && (
        <Delete
          productId={deleteTarget.productId}
          dagId={deleteTarget.dagId}
          hideModal={() => setDeleteTarget(null)}
          handleCancel={() => setDeleteTarget(null)}
        />
      )}
    </Layout>
  );
}
