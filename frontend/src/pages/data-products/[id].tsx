import { Tab, TabGroup, TabList, Button } from '@tremor/react';
import { HiUser } from 'react-icons/hi';
import Layout from '@/common/components/Dashboard/Layout';
import { useState } from 'react';
import { useRouter } from 'next/router';
import { useSelector } from 'react-redux';
import GeneralDataProducts from '@/common/components/DataProductsView/GeneralDataProductsTab';
import MapDataProductsTab from '@/common/components/DataProductsView/MapDataProductsTab';
import { useTranslation } from 'react-i18next';
import AccessManagementDataProductDialog from '@/common/components/DataProductsView/AccessManagementDialog';
import GovernanceDataProductsTab from '@/common/components/DataProductsView/GovernanceDataProductsTab';
import InputPorts from '@/common/components/DataProductsView/InputPorts';
import AuditTrail from '@/common/components/DataProductsView/AuditTrail';
import AnalyticsDataModel from '@/modules/process/components/StepperElements/AnalyticsDataModel';
import Charts from '@/modules/process/components/StepperElements/Charts';
import ExecutionSummary from '@/modules/data-product/components/ExecutionSummary';
import { useGetDataProductQuery } from '@/modules/data-product/data-product';
import { useGetProcessQuery } from '@/modules/process/process';
import { DagDetails } from '@/modules/process/interface';
import { selectCurrentUser } from '@/modules/auth/auth';
import { useModal } from '@/common/hooks/use-modal';
import { Delete } from '@/modules/data-product/views/delete';
import EditDataProduct from '../../modules/data-product/views/edit';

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
  const currentUser = useSelector(selectCurrentUser);
  const { t, i18n } = useTranslation();
  const [isAccessManagementDialogOpen, setIsAccessManagementDialogOpen] =
    useState<boolean>(false);
  const productId = Array.isArray(id) ? id[0] : id;
  const showDataProductDeleteConfirmModal = (productId: string) => {
    showModal({
      title: `${t('deleteDataProduct.title')}`,
      Component: () => (
        <div>
          <Delete
            productId={productId}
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
  const [isEditSidebarOpen, setEditSidebarOpen] = useState(false);
  const [editFormData, setEditFormData] = useState({});

  const closeEditSidebar = () => {
    setEditSidebarOpen(false);
    setEditFormData({});
  };

  const handleCancel = () => {
    hideModal();
  };
  const userRoles = currentUser?.realm_access.roles || [];
  const isTeamViewer = userRoles.includes(`${dataProduct?.id}_viewer`);
  const isTeamEditor = userRoles.includes(`${dataProduct?.id}_editor`);

  const isPrivate = dataProduct?.access_type === 'private';
  const isPublic = dataProduct?.access_type === 'public';
  const isTeamOnly = dataProduct?.access_type === 'teamonly';

  const myId = currentUser?.id || '';
  const isOwner = myId === dataProduct?.owner_id;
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
  return (
    <Layout>
      <div className="shadow-inner shadow-black">
        <AccessManagementDataProductDialog
          isAccessManagementDialogOpen={isAccessManagementDialogOpen}
          setIsAccessManagementDialogOpen={setIsAccessManagementDialogOpen}
        />
      </div>
      <div className="mx-2">
        <div className="flex justify-between my-1">
          <div className="flex space-x-1">
            <p className="text-xl text-[#374151] font-[400] m-1">
              {dataProduct.name}
            </p>
            <p className="text-xl text-[#374151] font-[400] m-1">{isPrivate}</p>
            {isPrivate && !isOwner && (
              <Button
                variant="light"
                size="xs"
                onClick={() => setIsAccessManagementDialogOpen(true)}
                className="px-4 h-8 bg-[#777777] hover:bg-[#828282] text-white hover:text-gray-200 rounded-md"
              >
                {t('accessManagement.requestAccessBtn')}
              </Button>
            )}
            {isPublic && (
              <p className="text-sm text-green-600 font-medium m-1">
                {t('dataProductDetails.publicAccess')}
              </p>
            )}
            {isTeamOnly && (
              <>
                {!isTeamViewer && !isTeamEditor && (
                  <Button
                    variant="light"
                    size="xs"
                    onClick={() => setIsAccessManagementDialogOpen(true)}
                    className="px-4 h-8 bg-[#777777] hover:bg-[#828282] text-white hover:text-gray-200 rounded-md"
                  >
                    {t('accessManagement.requestAccessBtn')}
                  </Button>
                )}
                {isTeamViewer && (
                  <p className="text-sm text-blue-600 font-medium m-1">
                    {t('dataProductDetails.viewerAccess')}
                  </p>
                )}
                {isTeamEditor && (
                  <p className="text-sm text-purple-600 font-medium m-1">
                    {t('dataProductDetails.editorAccess')}
                  </p>
                )}
              </>
            )}
          </div>
          {/* Show Delete Button only if the current user is the owner */}
          {isOwner && (
            <div className="mr-2 space-x-1">
              <Button
                variant="secondary"
                className="hover:bg-transparent text-[#3B82F6]"
                size="md"
                onClick={() =>
                  showDataProductDeleteConfirmModal(productId ? productId : '')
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
              className={i18n.language === 'fr' ? 'max-w-2xl' : 'max-w-xl'}
              index={selectedTabs.tabsListOne}
            >
              <TabList variant="line">
                <Tab
                  onClick={() =>
                    setSelectedTabs((e) => ({ ...e, tabsListOne: 0 }))
                  }
                  value="general"
                  className="flex flex-col items-center"
                >
                  <HiUser
                    size={17}
                    className="inline-block relative bottom-[0.1rem] mr-2"
                  />
                  <p className="inline-block">
                    {t('dataProductDetails.firstTabGeneral')}
                  </p>
                </Tab>
                <Tab
                  value="general"
                  className="flex flex-col items-center"
                  onClick={() =>
                    setSelectedTabs((e) => ({ ...e, tabsListOne: 1 }))
                  }
                >
                  <HiUser
                    size={17}
                    className="inline-block relative bottom-[0.1rem] mr-2"
                  />
                  <p className="inline-block">
                    {t('dataProductDetails.firstTabInputPorts')}
                  </p>
                </Tab>
                {(isOwner || isTeamEditor || isPublic) ? (
                  <>
                    <Tab value="general" className="flex flex-col items-center">
                      <HiUser
                        size={17}
                        className="inline-block relative bottom-[0.1rem] mr-2"
                      />
                      <p className="inline-block">
                        {t('dataProductDetails.firstTabOutputPorts')}
                      </p>
                    </Tab>
                    <Tab
                      value="general"
                      onClick={() =>
                        setSelectedTabs((prevState) => ({
                          ...prevState,
                          tabsListOne: 3,
                        }))
                      }
                      className="flex flex-col items-center"
                    >
                      <HiUser
                        size={17}
                        className="inline-block relative bottom-[0.1rem] mr-2"
                      />
                      <p className="inline-block">
                        {t('dataProductDetails.firstTabAuditTrail')}
                      </p>
                    </Tab>
                    <Tab
                      value="general"
                      className="flex flex-col items-center cursor-pointer"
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
                      <p className="inline-block">
                        {t('dataProductDetails.firstTabGovernance')}
                      </p>
                    </Tab>
                  </>
                ) : (
                  <></>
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
        {selectedTabs.tabsListOne === 3 && (
          <AuditTrail dataProduct={dataProduct} />
        )}
        {selectedTabs.tabsListOne === 4 && <GovernanceDataProductsTab />}
        <section className="my-7">
          <div className="space-y-2">
            <TabGroup
              defaultIndex={selectedTabs.tabsListTwo}
              className={i18n.language === 'fr' ? 'max-w-2xl' : 'max-w-xl'}
            >
              <TabList variant="line">
                <Tab
                  onClick={() =>
                    setSelectedTabs((e) => ({ ...e, tabsListTwo: 0 }))
                  }
                  className="!border-gray-700 focus:!border-b-[2px] !text-gray-700 !focus:text-black"
                  value="1"
                >
                  {t('dataProductDetails.secondTabMap')}
                </Tab>
                {isOwner || !isPrivate ? (
                  <>
                    <Tab
                      onClick={() =>
                        setSelectedTabs((e) => ({ ...e, tabsListTwo: 1 }))
                      }
                      className="!border-gray-700 focus:!border-b-[2px] !text-gray-700 !focus:text-black"
                      value="2"
                    >
                      {t('dataProductDetails.secondTabExecution')}
                    </Tab>
                    <Tab
                      onClick={() =>
                        setSelectedTabs((e) => ({ ...e, tabsListTwo: 2 }))
                      }
                      className="!border-gray-700 focus:!border-b-[2px] !text-gray-700 !focus:text-black"
                      value="3"
                    >
                      {t('dataProductDetails.secondTabDataModel')}{' '}
                    </Tab>
                    <Tab
                      onClick={() =>
                        setSelectedTabs((e) => ({ ...e, tabsListTwo: 3 }))
                      }
                      className="!border-gray-700 focus:!border-b-[2px] !text-gray-700 !focus:text-black"
                      value="4"
                    >
                      {t('dataProductDetails.secondTabChart')}
                    </Tab>
                    <Tab
                      className="!border-gray-700 focus:!border-b-[2px] !text-gray-700 !focus:text-black"
                      value="3"
                    >
                      {t('dataProductDetails.secondTabHistory')}
                    </Tab>
                  </>
                ) : (
                  <></>
                )}
              </TabList>
            </TabGroup>
          </div>
        </section>
        {selectedTabs.tabsListTwo === 0 && (
          <MapDataProductsTab
            dataProduct={dataProduct}
            setSelectedTabs={setSelectedTabs}
          />
        )}
        {selectedTabs.tabsListTwo === 1 && (
          <ExecutionSummary processId={dataProduct.name} />
        )}
        {selectedTabs.tabsListTwo === 2 && (
          <AnalyticsDataModel dataSourceName={dataProduct.name} />
        )}
        {selectedTabs.tabsListTwo === 3 && (
          <Charts
            createChartUrl={process?.dataset_url ?? null}
            dagId={dataProduct.name}
          />
        )}
      </div>
      <EditDataProduct
        formDataInput={editFormData}
        isOpen={isEditSidebarOpen}
        onClose={closeEditSidebar}
      />
    </Layout>
  );
}
