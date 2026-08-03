import React, { useState } from 'react';
import { Button } from '@tremor/react';
import { Loader } from '@/common/components/ui/Loader';
import { usePermission } from '@/common/hooks/use-permission';
import { useGetProcessQuery } from '../process';
import { DagDetails } from '../interface';
import ProcessCard from '../components/ProcessCard';
import { AddProcess } from './add';
import { useGetAllPipelinesQuery } from '@/modules/pipeline/pipeline';
import { PaginatedResponse, PipelineData } from '@/modules/pipeline/interface';
import { useTranslation } from 'react-i18next';
import { Switch } from '@tremor/react';
import PageHeading from '@/common/components/ui/PageHeading';
import Pagination from '@/common/components/ui/Pagination';

export default function ProcessChainList() {
  const { hasPermission } = usePermission();
  const [addComponent, setAddComponent] = useState(false);
  const { t } = useTranslation();
  const closePanel = () => {
    setAddComponent(false);
  };
  //  pageSize = -1 means to get all the data
  const {
    data: pipelineList,
    isSuccess: isSuccessPipeline,
  }: { data?: PaginatedResponse<PipelineData>; isSuccess: boolean } =
    useGetAllPipelinesQuery({ page: 1, pageSize: '-1' });

  const [searchInput, setSearchInput] = useState<string>('');
  const { data, isLoading, isSuccess, refetch } =
    useGetProcessQuery(searchInput);

  const [currentPage, setCurrentPage] = useState(1);
  const defaultPageSize = 5;

  const [showDisabled, setShowDisabled] = useState(false);
  const toggleShowDisabled = () => {
    setShowDisabled(!showDisabled);
  };

  const processChainToShowLength = showDisabled
    ? (data?.dags?.length ?? 0)
    : (data?.dags?.filter((dag) => dag.status === false).length ?? 0);

  const renderProcessChainData = (processChainList: DagDetails[]) => {
    var processChainToShow = null;
    if (!showDisabled) {
      processChainToShow = processChainList.filter(
        (dag) => dag.status == false
      );
    } else {
      processChainToShow = processChainList;
    }
    if (!defaultPageSize && !!pipelineList) {
      return processChainToShow.map((process) => {
        return (
          <ProcessCard
            key={process.dag_id}
            process={process}
            pipelineList={pipelineList}
            showDisabled={showDisabled}
            latest_dag_run_status={process.latest_dag_run_status || null}
          />
        );
      });
    }

    const startIndex = (currentPage - 1) * defaultPageSize;
    const endIndex = startIndex + defaultPageSize;
    if (!!pipelineList) {
      return processChainToShow?.slice(startIndex, endIndex).map((process) => {
        return (
          <ProcessCard
            key={process.dag_id}
            process={process}
            pipelineList={pipelineList}
            showDisabled={showDisabled}
            latest_dag_run_status={process.latest_dag_run_status || null}
          />
        );
      });
    }
  };

  return (
    <div>
      <PageHeading
        title={t('processChain.processChain')}
        subtitle={t('processChain.viewAndManageProcessChains')}
        className="mb-0"
        action={
          hasPermission('process:add') && (
            <Button
              className="bg-primary border-0"
              onClick={(event) => {
                event.preventDefault();
                setAddComponent(true);
              }}
            >
              {t('processChain.addProcessChain')}
            </Button>
          )
        }
      />
      <input
        type="text"
        placeholder={t('processChain.searchForProcesscChains')}
        className="w-full border border-gray-300 rounded-md p-2 mt-3"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
      />
      <div className="mt-3 flex justify-end items-center">
        <label htmlFor="switch" className="mr-2 text-gray-600">
          {t('processChain.ShowDisabledProcessChain')}
        </label>
        <Switch
          id="switch"
          name="switch"
          checked={showDisabled}
          onChange={toggleShowDisabled}
        />
      </div>
      <div className="mt-5">
        {isLoading && (
          <div className="flex h-96 bg-white shadow-md border rounded-md items-center justify-center">
            <div className="w-16 h-16">
              <Loader />
            </div>
          </div>
        )}
        {isSuccess && pipelineList && (
          <div>
            {renderProcessChainData(data?.dags)}
            <Pagination
              currentPage={currentPage}
              totalItems={processChainToShowLength}
              pageSize={defaultPageSize}
              onPageChange={setCurrentPage}
              variant="simple"
            />
          </div>
        )}
      </div>
      {addComponent && isSuccessPipeline && pipelineList && (
        <AddProcess
          pipelineList={pipelineList}
          refetch={refetch}
          panelState={addComponent}
          closePanel={closePanel}
        />
      )}
    </div>
  );
}
