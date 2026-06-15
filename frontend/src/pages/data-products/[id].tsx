import {
  Tab,
  TabGroup,
  TabList,
  Button,
  Table,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableBody,
  TableCell,
} from '@tremor/react';
import { ArrowLeft, BarChart3, Share2 } from 'lucide-react';
import Layout from '@/common/components/Dashboard/Layout';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import GeneralDataProducts from '@/common/components/DataProductsView/GeneralDataProductsTab';
import MapDataProductsTab from '@/common/components/DataProductsView/MapDataProductsTab';
import { useTranslation } from 'react-i18next';
import AccessManagementDataProductDialog from '@/common/components/DataProductsView/AccessManagementDialog';
import GovernanceDataProductsTab from '@/common/components/DataProductsView/GovernanceDataProductsTab';
import AccessRequestHistoryTab from '@/common/components/DataProductsView/AccessRequestHistoryTab';
import InputPorts from '@/common/components/DataProductsView/InputPorts';
import AuditTrail from '@/common/components/DataProductsView/AuditTrail';
import ExecutionHistory from '@/common/components/DataProductsView/ExecutionHistory';
import AnalyticsDataModel from '@/modules/process/components/StepperElements/AnalyticsDataModel';
import Charts from '@/modules/process/components/StepperElements/Charts';
import ExecutionSummary from '@/modules/data-product/components/ExecutionSummary';
import {
  useGetDataProductPermissionsByIdQuery,
  useGetDataProductQuery,
  useGetDataProductPreviewQuery,
  useGetDataProductHasDataQuery,
} from '@/modules/data-product/data-product';
import { useGetProcessQuery } from '@/modules/process/process';
import { useGetUserRolesQuery } from '@modules/user/user';
import type { DagDetails } from '@/modules/process/interface';
import { useModal } from '@/common/hooks/use-modal';
import { Delete } from '@/modules/data-product/views/delete';
import { motion, AnimatePresence } from 'framer-motion';
import TopBar from '@/common/components/Dashboard/TopBar';
import ShareDataProductModal from '@/modules/data-product/components/ShareDataProduct';
import { DataProductScope, TeamMember } from '@/modules/data-product/interface';
import { useGetMyAccessRequestsQuery } from '@/modules/access-request/access-request';
import getConfig from 'next/config';
import {
  DATA_PRODUCT_TAB_INDEXES,
  DATA_PRODUCT_TAB_QUERY_VALUES,
} from '@/common/constants/notificationTargets';

const { publicRuntimeConfig } = getConfig();
export interface ISelectedTabs {
  tabsListOne: number;
  tabsListTwo: number;
}

function DataProductPreviewTab({ dataProductId }: { dataProductId: string }) {
  const { data, isLoading, error } = useGetDataProductPreviewQuery({
    id: dataProductId,
  });
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <div className="p-4 text-gray-600">
        {t('common.loading') || 'Loading...'}
      </div>
    );
  }
  if (error) {
    const message =
      (error as any)?.data?.error ||
      (error as any)?.error ||
      'Unable to load preview';
    return <div className="p-4 text-red-600 text-sm">{message}</div>;
  }
  if (!data || !data.rows || data.rows.length === 0) {
    return (
      <div className="p-4 text-gray-600">
        {t('dataProductDetails.noDataToPreview') || 'No data to preview.'}
      </div>
    );
  }

  return (
    <div className="mt-2">
      <div className="text-xs text-gray-600 mb-2">
        {t('dataProductDetails.previewMeta') ||
          'Showing first 10 rows (masked where sensitive).'}
      </div>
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

export default function DataProductDetailsPage() {
  const { showModal, hideModal } = useModal();
  const router = useRouter();
  const { id } = router.query;
  const [selectedTabs, setSelectedTabs] = useState<ISelectedTabs>({
    tabsListOne: 0,
    tabsListTwo: 0,
  });
  const { t } = useTranslation();
  const [isAccessManagementDialogOpen, setIsAccessManagementDialogOpen] =
    useState<boolean>(false);

  const [isShareUIVisible, setIsShareUIVisible] = useState<boolean>(false);

  const productId = Array.isArray(id) ? id[0] : id;
  const shareButtonRef = useRef<HTMLButtonElement>(null);

  const {
    data: hasDataResp,
    isLoading: hasDataLoading,
    error: hasDataError,
  } = useGetDataProductHasDataQuery(
    { dataProductId: productId || '' },
    { skip: !productId }
  );

  const showDataProductDeleteConfirmModal = (
    productId: string,
    dagId: string
  ) => {
    showModal({
      title: `${t('dataProduct.delete.title')}`,
      Component: () => (
        <div>
          <Delete
            productId={productId}
            dagId={dagId}
            hideModal={hideModal}
            handleCancel={handleCancel}
          />
        </div>
      ),
    });
  };

  const {
    data: dataProduct,
    error: productError,
    isLoading: productLoading,
  } = useGetDataProductQuery(productId || '', {
    skip: !productId,
  });

  const { data: processResponse } = useGetProcessQuery(dataProduct?.name);
  const process = (processResponse?.dags as DagDetails[])?.find(
    (dag) => dag.dag_id === dataProduct?.name
  );

  const handleCancel = () => {
    hideModal();
  };

  const {
    data: userRoles,
    isLoading: rolesLoading,
    isError: rolesError,
  } = useGetUserRolesQuery();

  const {
    data: permissionData,
    error: permissionError,
    isLoading: permissionLoading,
  } = useGetDataProductPermissionsByIdQuery(productId || '', {
    skip: !productId,
  });

  const hasPermission = (scope: DataProductScope) => {
    return permissionData?.scopes?.includes(scope);
  };

  const isOwner = () => hasPermission(DataProductScope.own);
  const isViewer = () => hasPermission(DataProductScope.view);
  const isEditor = () => hasPermission(DataProductScope.edit);
  const isConsumer = () => hasPermission(DataProductScope.consume);
  const isTeamAdmin = userRoles?.roles?.includes('team_admin');
  const { data: myRequestsData } = useGetMyAccessRequestsQuery();
  const existingRequest = myRequestsData?.requests?.find(
    (r) =>
      r.resource.id === productId &&
      (r.status === 'PENDING' || r.status === 'APPROVED')
  );

  const isPublic = dataProduct?.access_type === 'public';
  const isPrivate = dataProduct?.access_type === 'private';
  const isTeamOnly = dataProduct?.access_type === 'teamonly';
  const canOpenGovernanceTab = Boolean(
    permissionData?.scopes?.includes(DataProductScope.own) ||
      permissionData?.scopes?.includes(DataProductScope.edit)
  );
  const previewAllowed = Boolean(
    dataProduct?.enable_preview &&
      isPublic &&
      !isOwner() &&
      !isEditor() &&
      !isConsumer()
  );

  const handleShareExternally = () => {
    setIsShareUIVisible(!isShareUIVisible);
  };

  const handleHideShareUI = () => {
    setIsShareUIVisible(false);
  };

  const handlePrimaryTabChange = (tabIndex: number) => {
    setSelectedTabs((current) => ({ ...current, tabsListOne: tabIndex }));

    const nextQuery = { ...router.query };
    if (tabIndex === DATA_PRODUCT_TAB_INDEXES.governance) {
      nextQuery.tab = DATA_PRODUCT_TAB_QUERY_VALUES.governance;
    } else if (nextQuery.tab) {
      delete nextQuery.tab;
    } else {
      return;
    }

    router.replace(
      {
        pathname: router.pathname,
        query: nextQuery,
      },
      undefined,
      { shallow: true }
    );
  };

  useEffect(() => {
    if (productError?.status === 404 || productError?.status === 401) {
      router.push('/data-products');
    }
  }, [productError, router]);

  useEffect(() => {
    const requestedTab = Array.isArray(router.query.tab)
      ? router.query.tab[0]
      : router.query.tab;

    if (
      router.isReady &&
      requestedTab === DATA_PRODUCT_TAB_QUERY_VALUES.governance &&
      canOpenGovernanceTab
    ) {
      setSelectedTabs((current) => ({
        ...current,
        tabsListOne: DATA_PRODUCT_TAB_INDEXES.governance,
      }));
    }
  }, [canOpenGovernanceTab, router.isReady, router.query.tab]);

  if (productLoading) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-gray-600">Loading...</div>
        </div>
      </Layout>
    );
  }

  if (productError) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-red-600">Error</div>
        </div>
      </Layout>
    );
  }

  if (!dataProduct) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-full">
          <div className="text-xl text-gray-600">Not Found</div>
        </div>
      </Layout>
    );
  }

  if (rolesLoading) return <p>Loading roles...</p>;
  if (permissionLoading) return <p>Loading permissions...</p>;
  if (rolesError) return <p>Error loading roles.</p>;
  if (permissionError) return <p>Error loading permissions.</p>;
  return (
    <Layout>
      <TopBar route="" />
      <div className="shadow-inner shadow-black/10">
        <AccessManagementDataProductDialog
          isAccessManagementDialogOpen={isAccessManagementDialogOpen}
          setIsAccessManagementDialogOpen={setIsAccessManagementDialogOpen}
          isTeamAdmin={isTeamAdmin}
          requestInfo={dataProduct}
        />
      </div>

      <div className="mx-2">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center my-4 gap-4">
          <div className="flex items-center space-x-2 flex-wrap gap-y-2">
            <motion.button
              onClick={() => router.push('/data-products')}
              className="flex items-center gap-2 px-3 py-2 text-gray-600 hover:bg-gray-200 rounded-lg transition-all duration-200 ease-in-out"
              title={t('dataProduct.backTitle')}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
            >
              <ArrowLeft className="h-6 w-6" />
              <span className="hidden sm:inline">{t('dataProduct.back')}</span>
            </motion.button>
            <p className="text-2xl text-gray-800 font-bold ml-4">
              {dataProduct.name}
            </p>
            <div className="flex items-center space-x-2 ml-4">
              {isViewer() && isPublic && (
                <motion.span
                  className="text-sm text-primary font-medium bg-green-100 px-2 py-1 rounded-md"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  {t('accessType.public')}
                </motion.span>
              )}
              {isViewer() && isPrivate && (
                <motion.span
                  className="text-sm text-red-600 font-medium bg-red-100 px-2 py-1 rounded-md"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.1 }}
                >
                  {t('accessType.private')}
                </motion.span>
              )}
              {isViewer() && isTeamOnly && (
                <motion.span
                  className="text-sm text-blue-600 font-medium bg-blue-100 px-2 py-1 rounded-md"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: 0.2 }}
                >
                  {t('accessType.teamOnly')}
                </motion.span>
              )}
            </div>
            {isPublic && !isOwner() && !isEditor() && !isConsumer() && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: 0.3 }}
              >
                {existingRequest?.status === 'PENDING' ? (
                  <span className="px-4 py-1.5 text-sm font-medium text-yellow-700 bg-yellow-100 rounded-md sm:ml-4">
                    {t('accessManagement.requestPending')}
                  </span>
                ) : existingRequest?.status === 'APPROVED' ? (
                  <span className="px-4 py-1.5 text-sm font-medium text-green-700 bg-green-100 rounded-md sm:ml-4">
                    {t('accessManagement.accessGranted')}
                  </span>
                ) : (
                  <Button
                    variant="light"
                    size="xs"
                    onClick={() => setIsAccessManagementDialogOpen(true)}
                    className="px-4 h-8 bg-[#777777] hover:bg-[#828282] text-white hover:text-gray-200 rounded-md sm:ml-4 transition-all duration-200 ease-in-out"
                  >
                    {t('accessManagement.requestAccessBtn')}
                  </Button>
                )}
              </motion.div>
            )}
            {previewAllowed && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: 0.35 }}
              >
                <Button
                  variant="light"
                  size="xs"
                  onClick={() =>
                    handlePrimaryTabChange(DATA_PRODUCT_TAB_INDEXES.preview)
                  }
                  className="px-4 h-8 bg-[#777777] hover:bg-[#828282] text-white hover:text-gray-200 rounded-md sm:ml-4 transition-all duration-200 ease-in-out"
                  data-testid="preview-button"
                >
                  {t('dataProductDetails.preview') || 'Preview'}
                </Button>
              </motion.div>
            )}
          </div>
          <motion.div
            className="flex items-center space-x-2 relative flex-wrap justify-end"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: 0.4 }}
          >

            {(isOwner() || isEditor()) && (
              <motion.button
                ref={shareButtonRef}
                data-share-button
                onClick={handleShareExternally}
                className={`flex items-center gap-2 px-4 py-2 rounded-md transition-all duration-200 ease-in-out text-sm font-medium ${
                  isShareUIVisible
                    ? 'bg-primary/90 text-white shadow-lg'
                    : 'bg-primary text-white hover:bg-primary/90 hover:shadow-md'
                }`}
                whileHover={{ scale: 1.02, y: -1 }}
                whileTap={{ scale: 0.98 }}
                title="Share this data product externally"
              >
                <motion.div
                  animate={{ rotate: isShareUIVisible ? 180 : 0 }}
                  transition={{ duration: 0.3 }}
                >
                  <Share2 className="h-4 w-4" />
                </motion.div>
                <span className="hidden sm:inline">
                  {t('dataProduct.share.title')}
                </span>
              </motion.button>
            )}

            {(isOwner() || isEditor()) && (
              <ShareDataProductModal
                isOpen={isShareUIVisible}
                onClose={handleHideShareUI}
                dataProduct={dataProduct}
                buttonRef={shareButtonRef}
                dataProductId={id as string}
                ownerId={
                  dataProduct.team?.members?.find(
                    (m: TeamMember) => m.role === 'owner'
                  )?.id
                }
              />
            )}

            {isOwner() && (
              <Button
                variant="secondary"
                className="hover:bg-transparent mt-2 sm:mt-0 text-primary hover:text-primary/80 transition-all duration-200 ease-in-out"
                size="md"
                onClick={() =>
                  showDataProductDeleteConfirmModal(
                    productId ? productId : '',
                    dataProduct.name
                  )
                }
              >
                {t('dataProductDetails.deleteButton')}
              </Button>
            )}
          </motion.div>
        </div>
        <AnimatePresence>
        </AnimatePresence>
        <nav className="mb-6">
          <div className="mx-auto space-y-4">
            <TabGroup
              defaultIndex={selectedTabs.tabsListOne}
              className="w-full overflow-x-auto"
              index={selectedTabs.tabsListOne}
            >
              <TabList
                variant="line"
                className="flex items-stretch w-max border-b border-gray-200"
              >
                <Tab
                  onClick={() =>
                    handlePrimaryTabChange(DATA_PRODUCT_TAB_INDEXES.general)
                  }
                  value="general"
                  className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                >
                  <p className="inline-block whitespace-nowrap">
                    {t('dataProductDetails.firstTabGeneral')}
                  </p>
                </Tab>
                <Tab
                  value="general"
                  className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                  onClick={() =>
                    handlePrimaryTabChange(DATA_PRODUCT_TAB_INDEXES.inputPorts)
                  }
                >
                  <p className="inline-block whitespace-nowrap">
                    {t('dataProductDetails.firstTabInputPorts')}
                  </p>
                </Tab>
                {(isOwner() ||
                  (isViewer() && isPublic) ||
                  isConsumer() ||
                  isEditor()) && (
                  <>
                    <Tab
                      value="general"
                      className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                      onClick={() =>
                        handlePrimaryTabChange(
                          DATA_PRODUCT_TAB_INDEXES.outputPorts
                        )
                      }
                    >
                      <p className="inline-block whitespace-nowrap">
                        {t('dataProductDetails.firstTabOutputPorts')}
                      </p>
                    </Tab>
                    {(isOwner() || isEditor()) && (
                      <Tab
                        value="general"
                        onClick={() =>
                          handlePrimaryTabChange(
                            DATA_PRODUCT_TAB_INDEXES.auditTrail
                          )
                        }
                        className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                      >
                        <p className="inline-block whitespace-nowrap">
                          {t('dataProductDetails.firstTabAuditTrail')}
                        </p>
                      </Tab>
                    )}
                    {(isOwner() || isEditor()) && (
                      <Tab
                        value="general"
                        className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                        onClick={() =>
                          handlePrimaryTabChange(
                            DATA_PRODUCT_TAB_INDEXES.governance
                          )
                        }
                      >
                        <p className="inline-block whitespace-nowrap">
                          {t('dataProductDetails.firstTabGovernance')}
                        </p>
                      </Tab>
                    )}
                    {(isOwner() || isEditor()) && (
                      <Tab
                        value="general"
                        className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                        onClick={() =>
                          handlePrimaryTabChange(
                            DATA_PRODUCT_TAB_INDEXES.accessRequestHistory
                          )
                        }
                      >
                        <p className="inline-block whitespace-nowrap">
                          {t('dataProductDetails.firstTabAccessRequestHistory')}
                        </p>
                      </Tab>
                    )}
                  </>
                )}
                {previewAllowed && (
                  <Tab
                    value="preview"
                    className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
                    onClick={() =>
                      handlePrimaryTabChange(DATA_PRODUCT_TAB_INDEXES.preview)
                    }
                  >
                    <p className="inline-block whitespace-nowrap">
                      {t('dataProductDetails.preview') || 'Preview'}
                    </p>
                  </Tab>
                )}
              </TabList>
            </TabGroup>
          </div>
        </nav>
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedTabs.tabsListOne}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {selectedTabs.tabsListOne === DATA_PRODUCT_TAB_INDEXES.general && (
              <GeneralDataProducts dataProduct={dataProduct} />
            )}
            {selectedTabs.tabsListOne ===
              DATA_PRODUCT_TAB_INDEXES.inputPorts && (
              <InputPorts dataProduct={dataProduct} />
            )}
            {selectedTabs.tabsListOne === DATA_PRODUCT_TAB_INDEXES.auditTrail &&
              (isOwner() || isEditor()) && (
                <AuditTrail dataProduct={dataProduct} />
              )}
            {selectedTabs.tabsListOne === DATA_PRODUCT_TAB_INDEXES.governance &&
              (isOwner() || isEditor()) && <GovernanceDataProductsTab />}
            {selectedTabs.tabsListOne ===
              DATA_PRODUCT_TAB_INDEXES.accessRequestHistory &&
              isOwner() && <AccessRequestHistoryTab dpId={dataProduct.id} />}
            {selectedTabs.tabsListOne === DATA_PRODUCT_TAB_INDEXES.preview &&
              previewAllowed && (
                <DataProductPreviewTab dataProductId={productId as string} />
              )}
          </motion.div>
        </AnimatePresence>

        <TabGroup defaultIndex={selectedTabs.tabsListTwo} className="mt-6">
          <TabList className="flex items-stretch w-max border-b border-gray-200">
            <Tab
              onClick={() =>
                setSelectedTabs({ ...selectedTabs, tabsListTwo: 0 })
              }
              className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
            >
              {t('dataProductDetails.secondTabMap')}
            </Tab>
            {(isOwner() || isEditor() || isConsumer()) && (
              <Tab
                onClick={() =>
                  setSelectedTabs({ ...selectedTabs, tabsListTwo: 1 })
                }
                className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
              >
                {t('dataProductDetails.secondTabExecution')}
              </Tab>
            )}
            <Tab
              onClick={() =>
                setSelectedTabs({ ...selectedTabs, tabsListTwo: 2 })
              }
              className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
            >
              {t('dataProductDetails.secondTabDataModel')}
            </Tab>
            {(isOwner() || isEditor() || isConsumer()) && (
              <Tab
                onClick={() =>
                  setSelectedTabs({ ...selectedTabs, tabsListTwo: 3 })
                }
                className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
              >
                {t('dataProductDetails.secondTabChart')}
              </Tab>
            )}
            {(isOwner() || isEditor() || isConsumer()) && (
              <Tab
                onClick={() =>
                  setSelectedTabs({ ...selectedTabs, tabsListTwo: 4 })
                }
                className="flex flex-col items-center flex-shrink-0 px-4 py-3 text-gray-600 hover:text-primary transition-colors duration-200 ease-in-out data-[selected=true]:text-primary data-[selected=true]:border-b-2 data-[selected=true]:border-primary data-[selected=true]:font-medium"
              >
                {t('dataProductDetails.secondTabHistory')}
              </Tab>
            )}
          </TabList>
        </TabGroup>
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedTabs.tabsListTwo + 'second'}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="mt-4"
          >
            {selectedTabs.tabsListTwo === 0 && (
              <MapDataProductsTab
                dataProduct={dataProduct}
                setSelectedTabs={setSelectedTabs}
              />
            )}
            {selectedTabs.tabsListTwo === 1 &&
              (isOwner() || isEditor() || isConsumer()) && (
                <ExecutionSummary processId={dataProduct.name} />
              )}
            {selectedTabs.tabsListTwo === 2 && (
              <>
                {hasDataLoading ? (
                  <div className="text-sm text-gray-600">
                    {t('dataProductDetails.checkingDataForModel') ||
                      'Checking data availability for the data model...'}
                  </div>
                ) : hasDataError ? (
                  <div className="text-sm text-red-600">
                    {t('dataProductDetails.dataModelError') ||
                      'Unable to load the data model at the moment.'}
                  </div>
                ) : hasDataResp?.has_data === false ? (
                  <div className="text-sm text-gray-600">
                    {t('dataProductDetails.noDataForDataModel') ||
                      'No data available yet to display the data model.'}
                  </div>
                ) : hasDataResp?.has_data ? (
                  <AnalyticsDataModel dataSourceName={dataProduct.name} />
                ) : null}
              </>
            )}
            {selectedTabs.tabsListTwo === 3 &&
              (isOwner() || isEditor() || isConsumer()) && (
                <Charts
                  createChartUrl={process?.dataset_url ?? null}
                  dagId={dataProduct.name}
                />
              )}
            {selectedTabs.tabsListTwo === 4 &&
              (isOwner() || isEditor() || isConsumer()) && (
                <ExecutionHistory dagId={dataProduct.name} />
              )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Layout>
  );
}
