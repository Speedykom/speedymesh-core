import { Tab, TabGroup, TabList, Button } from '@tremor/react';
import { HiUser } from 'react-icons/hi';
import Layout from '@/common/components/Dashboard/Layout';
import { useEffect, useState } from 'react';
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
import { useGetDataProductQuery } from '@/modules/data-product/data-product';
import { useGetProcessQuery } from '@/modules/process/process';
import { useGetUserRolesQuery } from '@modules/user/user';
import { DagDetails } from '@/modules/process/interface';
import { useModal } from '@/common/hooks/use-modal';
import { Delete } from '@/modules/data-product/views/delete';
import { HiArrowLeft } from 'react-icons/hi';

export interface ISelectedTabs {
  tabsListOne: number;
  tabsListTwo: number;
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
  const productId = Array.isArray(id) ? id[0] : id;
  const showDataProductDeleteConfirmModal = (
    productId: string,
    dagId: string
  ) => {
    showModal({
      title: `${t('deleteDataProduct.title')}`,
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

  const isOwner = () => userRoles?.roles?.includes(`${productId}_owner`);
  const isViewer = () => userRoles?.roles?.includes(`${productId}_viewer`);
  const isEditor = () => userRoles?.roles?.includes(`${productId}_editor`); //Role Given to Team Members
  const isConsumer = () => userRoles?.roles?.includes(`${productId}_consumer`); //Role Given to externals by Access Request Approval
  const isTeamAdmin = userRoles?.roles?.includes('team_admin');
  const isPublic = dataProduct?.access_type === 'public';
  const isPrivate = dataProduct?.access_type === 'private';
  const isTeamOnly = dataProduct?.access_type === 'teamonly';

  useEffect(() => {
    if (productError?.status === 404 || productError?.status === 401) {
      router.push('/data-products');
    }
  }, [productError, router]);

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
  if (rolesError) return <p>Error loading roles.</p>;
  return (
    <Layout>
      <div className="shadow-inner shadow-black">
        <AccessManagementDataProductDialog
          isAccessManagementDialogOpen={isAccessManagementDialogOpen}
          setIsAccessManagementDialogOpen={setIsAccessManagementDialogOpen}
          isTeamAdmin={isTeamAdmin}
          requestInfo={dataProduct}
        />
      </div>
      <div className="mx-2">
        <div className="flex justify-between items-center my-1">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => router.push('/data-products')}
              className="flex items-center gap-2 px-3 py-2 text-gray-600 hover:bg-gray-200 rounded-lg"
              title={t('dataProduct.backTitle')}
            >
              <HiArrowLeft className="h-6 w-6" />
              <span className="hidden sm:inline">{t('dataProduct.back')}</span>
            </button>
            <p className="text-xl text-gray-800 font-medium">
              {dataProduct.name}
            </p>
            <div className="flex items-center space-x-2">
              {isViewer() && isPublic && (
                <span className="text-sm text-green-600 font-medium bg-green-50 px-2 py-1 rounded-md">
                  {t('accessType.public')}
                </span>
              )}
              {isViewer() && isPrivate && (
                <span className="text-sm text-red-600 font-medium bg-red-50 px-2 py-1 rounded-md">
                  {t('accessType.private')}
                </span>
              )}
              {isViewer() && isTeamOnly && (
                <span className="text-sm text-blue-600 font-medium bg-blue-50 px-2 py-1 rounded-md">
                  {t('accessType.teamOnly')}
                </span>
              )}
            </div>
            {isPublic && !isOwner() && !isEditor() && !isConsumer() && (
              <Button
                variant="light"
                size="xs"
                onClick={() => setIsAccessManagementDialogOpen(true)}
                className="px-4 h-8 bg-[#777777] hover:bg-[#828282] text-white hover:text-gray-200 rounded-md sm:mr-2"
              >
                {t('accessManagement.requestAccessBtn')}
              </Button>
            )}
          </div>
          {isOwner() && (
            <div className="flex items-center space-x-2">
              <Button
                variant="secondary"
                className="hover:bg-transparent mt-2 sm:mt-0 text-[#3B82F6]"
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
            </div>
          )}
        </div>
        <nav>
          <div className="mx-auto space-y-12">
            <TabGroup
              defaultIndex={selectedTabs.tabsListOne}
              className="w-full overflow-x-auto"
              index={selectedTabs.tabsListOne}
            >
              <TabList variant="line" className="flex items-stretch w-max">
                {' '}
                <Tab
                  onClick={() =>
                    setSelectedTabs((e) => ({ ...e, tabsListOne: 0 }))
                  }
                  value="general"
                  className="flex flex-col items-center flex-shrink-0 px-4"
                >
                  <HiUser
                    size={17}
                    className="inline-block relative bottom-[0.1rem] mr-2"
                  />
                  <p className="inline-block whitespace-nowrap">
                    {t('dataProductDetails.firstTabGeneral')}
                  </p>
                </Tab>
                <Tab
                  value="general"
                  className="flex flex-col items-center flex-shrink-0 px-4"
                  onClick={() =>
                    setSelectedTabs((e) => ({ ...e, tabsListOne: 1 }))
                  }
                >
                  <HiUser
                    size={17}
                    className="inline-block relative bottom-[0.1rem] mr-2"
                  />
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
                      className="flex flex-col items-center flex-shrink-0 px-4"
                      onClick={() =>
                        setSelectedTabs((e) => ({ ...e, tabsListOne: 2 }))
                      }
                    >
                      <HiUser
                        size={17}
                        className="inline-block relative bottom-[0.1rem] mr-2"
                      />
                      <p className="inline-block whitespace-nowrap">
                        {t('dataProductDetails.firstTabOutputPorts')}
                      </p>
                    </Tab>
                    {(isOwner() || isEditor()) && (
                      <Tab
                        value="general"
                        onClick={() =>
                          setSelectedTabs((prevState) => ({
                            ...prevState,
                            tabsListOne: 3,
                          }))
                        }
                        className="flex flex-col items-center flex-shrink-0 px-4"
                      >
                        <HiUser
                          size={17}
                          className="inline-block relative bottom-[0.1rem] mr-2"
                        />
                        <p className="inline-block whitespace-nowrap">
                          {t('dataProductDetails.firstTabAuditTrail')}
                        </p>
                      </Tab>
                    )}
                    {(isOwner() || isEditor()) && (
                      <Tab
                        value="general"
                        className="flex flex-col items-center flex-shrink-0 px-4"
                        onClick={() =>
                          setSelectedTabs((prevState) => ({
                            ...prevState,
                            tabsListOne: 4,
                          }))
                        }
                      >
                        <HiUser
                          size={17}
                          className="inline-block relative bottom-[0.1rem] mr-2"
                        />
                        <p className="inline-block whitespace-nowrap">
                          {t('dataProductDetails.firstTabGovernance')}
                        </p>
                      </Tab>
                    )}
                    {(isOwner() || isEditor()) && (
                      <Tab
                        value="general"
                        className="flex flex-col items-center flex-shrink-0 px-4"
                        onClick={() =>
                          setSelectedTabs((prevState) => ({
                            ...prevState,
                            tabsListOne: 5,
                          }))
                        }
                      >
                        <HiUser
                          size={17}
                          className="inline-block relative bottom-[0.1rem] mr-2"
                        />
                        <p className="inline-block whitespace-nowrap">
                          {t('dataProductDetails.firstTabAccessRequestHistory')}
                        </p>
                      </Tab>
                    )}
                  </>
                )}
              </TabList>
            </TabGroup>
          </div>
        </nav>
        {selectedTabs.tabsListOne === 0 && (
          <GeneralDataProducts dataProduct={dataProduct} />
        )}
        {selectedTabs.tabsListOne === 1 && (
          <InputPorts dataProduct={dataProduct} />
        )}
        {selectedTabs.tabsListOne === 3 && (isOwner() || isEditor()) && (
          <AuditTrail dataProduct={dataProduct} />
        )}
        {selectedTabs.tabsListOne === 4 && (isOwner() || isEditor()) && (
          <GovernanceDataProductsTab />
        )}
        {selectedTabs.tabsListOne === 5 && isOwner() && (
          <AccessRequestHistoryTab dpId={dataProduct.id} />
        )}

        <TabGroup defaultIndex={selectedTabs.tabsListTwo}>
          <TabList>
            <Tab
              onClick={() =>
                setSelectedTabs({ ...selectedTabs, tabsListTwo: 0 })
              }
            >
              {t('dataProductDetails.secondTabMap')}
            </Tab>
            {(isOwner() || isEditor() || isConsumer()) && (
              <Tab
                onClick={() =>
                  setSelectedTabs({ ...selectedTabs, tabsListTwo: 1 })
                }
              >
                {t('dataProductDetails.secondTabExecution')}
              </Tab>
            )}
            <Tab
              onClick={() =>
                setSelectedTabs({ ...selectedTabs, tabsListTwo: 2 })
              }
            >
              {t('dataProductDetails.secondTabDataModel')}
            </Tab>
            {(isOwner() || isEditor() || isConsumer()) && (
              <Tab
                onClick={() =>
                  setSelectedTabs({ ...selectedTabs, tabsListTwo: 3 })
                }
              >
                {t('dataProductDetails.secondTabChart')}
              </Tab>
            )}
            {(isOwner() || isEditor() || isConsumer()) && (
              <Tab
                onClick={() =>
                  setSelectedTabs({ ...selectedTabs, tabsListTwo: 4 })
                }
              >
                {t('dataProductDetails.secondTabHistory')}
              </Tab>
            )}
          </TabList>
        </TabGroup>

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
          <AnalyticsDataModel dataSourceName={dataProduct.name} />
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
      </div>
    </Layout>
  );
}
