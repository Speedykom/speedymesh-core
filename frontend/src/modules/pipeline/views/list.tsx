'use client';

/* eslint-disable */
import { Button, Card, Callout, Select, SelectItem } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { usePermission } from '@/common/hooks/use-permission';
import { useModal } from '@/common/hooks/use-modal';
import { useRouter } from 'next/router';
import {
  useGetAllPipelinesQuery,
  useDownloadPipelineQuery,
  useUploadTemplateMutation,
} from '../pipeline';
import { AddPipeline } from './add';
import { DeletePipeline } from './delete';
import { UploadPipeline } from './upload';
import { TemplateModal } from './template-modal';
import { toast } from 'react-toastify';
import { skipToken } from '@reduxjs/toolkit/query/react';
import { RiDeleteBin6Line } from 'react-icons/ri';
import { CiSaveDown2 } from 'react-icons/ci';
import { IoIosWarning } from 'react-icons/io';
import { IoCheckmarkCircle } from 'react-icons/io5';
import { LuUploadCloud } from 'react-icons/lu';
import Image from 'next/image';
import UploadFilesModal from './upload-modal';
import { useDebounce } from 'use-debounce';
import { Plus } from 'lucide-react';
import { useSearch } from '@/common/context/SearchContext';

export const MyPipelines = () => {
  const router = useRouter();
  const { hasPermission } = usePermission();
  const { t } = useTranslation();
  const [template, setTemplate] = useState<any>();
  const [drawer, setDrawer] = useState(false);
  const [uploadDrawer, setUploadDrawer] = useState(false);
  const [uploadModal, setUploadModal] = useState(false);
  const [selectedPipeline, setSelectedPipeline] = useState('');
  const [filterField, setFilterField] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const defaultPageSize = 6;
  const { showModal, hideModal } = useModal();

  const { searchQuery } = useSearch();
  const [debouncedSearch] = useDebounce(searchQuery, 500);

  const { data, refetch, isFetching } = useGetAllPipelinesQuery({
    page: currentPage,
    pageSize: defaultPageSize,
    search: debouncedSearch.length >= 2 ? debouncedSearch : undefined,
    filter_field: filterField,
    filter_value: filterValue,
  });

  const [savePipelineAsTemplate] = useUploadTemplateMutation();

  const { data: downloadData, error: downloadError } = useDownloadPipelineQuery(
    selectedPipeline || skipToken,
    {
      refetchOnMountOrArgChange: true,
    }
  );

  useEffect(() => {
    if (searchQuery !== undefined) {
      setCurrentPage(1);
    }
  }, [searchQuery]);

  useEffect(() => {
    if (downloadData) {
      const blob = new Blob([downloadData], {
        type: 'application/octet-stream',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${selectedPipeline}.hpl`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } else if (downloadError) {
      toast.error(t('dataPipelines.pipelineDownloadFailed'), {
        position: 'top-right',
      });
    }
  }, [downloadData, downloadError, selectedPipeline]);

  const formatDate = (timestamp: string) => timestamp.split('T')[0];
  const formatTime = (timestamp: string) =>
    timestamp.split('T')[1]?.split('.')[0];

  const showConfirmModal = () =>
    showModal({
      title: '',
      Component: () => (
        <TemplateModal onSelect={onSelect} hideModal={hideModal} />
      ),
      props: {
        width: 'w-[550px]',
      },
    });

  const showPipelineDeleteConfirmModal = (name: string) =>
    showModal({
      title: `${t('pipeline.delete.title')} ${name}`,
      Component: () => <DeletePipeline hideModal={hideModal} taskId={name} />,
    });

  const saveAsTemplate = (name: string) => {
    savePipelineAsTemplate(name).then((res: any) => {
      if (res.error) {
        toast.error(t('pipeline.saveAsTemplate.errorMessage'), {
          position: 'top-right',
        });
      } else {
        toast.success(t('pipeline.saveAsTemplate.successMessage'), {
          position: 'top-right',
        });
      }
    });
  };

  const downloadPipeline = (name: string) => setSelectedPipeline(name);

  const onSelect = (res: any) => {
    if (res) setDrawer(true);
    setTemplate(res);
  };

  const renderCards = () => {
    const pipelines = data?.data || [];

    if (pipelines.length === 0) {
      return (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="text-center py-16">
            <div className="w-24 h-24 mx-auto mb-6 bg-gray-100 rounded-full flex items-center justify-center">
              <Plus className="w-12 h-12 text-gray-400" />
            </div>
            <h3 className="text-xl font-semibold text-gray-900 mb-2">
              {t('dataPipelines.noPipelinesFound')}
            </h3>
            <p className="text-gray-600 mb-6 max-w-md mx-auto">
              {t('dataPipelines.getStartedCreating')}
            </p>

            {hasPermission('pipeline:add') && (
              <>
                <button
                  onClick={showConfirmModal}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white font-semibold rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Plus size={16} />
                  {t('dataPipelines.addDataBtn')}
                </button>
              </>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-6">
          <div
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
            data-testid="pipelines-grid-container"
          >
            {pipelines.map((item, index) => (
              <Card
                key={index}
                className="w-full p-4 space-y-2"
                data-testid="pipeline-card"
                data-test-pipeline-name={item.name}
                data-test-pipeline-id={index}
              >
                <div className="flex justify-between items-center gap-2 min-w-0">
                  <h3
                    className="text-lg font-semibold cursor-pointer truncate"
                    title={item.name}
                    data-testid="pipeline-name"
                    onClick={() =>
                      router.push(`/pipelines/${encodeURIComponent(item.name)}`)
                    }
                  >
                    {item.name}
                  </h3>
                  <Image
                    src="/data-pipeline-icon.png"
                    width={30}
                    height={30}
                    alt="icon"
                  />
                </div>
                {item && item.created && (
                  <p className="text-sm text-gray-500">
                    {t('dataContract.creationDate')}: {formatDate(item.created)}
                  </p>
                )}
                {item && item.created && (
                  <p className="text-sm text-gray-500">
                    {t('common.at')}: {formatTime(item.created)} UTC
                  </p>
                )}
                <Callout
                  title={
                    item.check_text === 'ValidPipeline'
                      ? t('dataPipelines.validB')
                      : t('dataPipelines.invalidB')
                  }
                  color={item.check_text === 'ValidPipeline' ? 'green' : 'red'}
                  icon={
                    item.check_text === 'ValidPipeline'
                      ? IoCheckmarkCircle
                      : IoIosWarning
                  }
                  className="my-2"
                >
                  {item.check_text !== 'ValidPipeline' &&
                    t(`dataPipelines.checkText.${item.check_text}`, item.check_text)}
                </Callout>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="flex-1 min-w-[100px]"
                    onClick={() => saveAsTemplate(item.name)}
                    disabled={item.check_status === 'failed'}
                  >
                    {t('dataPipelines.saveBtn')}
                  </Button>
                  <Button
                    variant="light"
                    onClick={() => {
                      setUploadModal(true);
                    }}
                  >
                    <LuUploadCloud className="text-xl text-primary" />
                  </Button>
                  <Button
                    variant="light"
                    onClick={() => downloadPipeline(item.name)}
                  >
                    <CiSaveDown2 className="text-xl text-primary" />
                  </Button>
                  <Button
                    variant="light"
                    onClick={() => showPipelineDeleteConfirmModal(item.name)}
                  >
                    <RiDeleteBin6Line
                      className="text-xl text-red-500"
                      data-testid="delete-button"
                    />
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderPagination = () => {
    if (!data?.pagination?.total_items) return null;
    const { page, page_size, total_items, total_pages } = data.pagination;
    const start = (page - 1) * page_size + 1;
    const end = Math.min(page * page_size, total_items);

    return (
      <div className="flex flex-col sm:flex-row justify-between items-center mt-4 space-y-2 sm:space-y-0">
        <div className="text-sm">
          {start} - {end} {t('pagination.of')} {total_items}
        </div>
        <div className="flex gap-2">
          <Button
            size="xs"
            disabled={page === 1 || isFetching}
            onClick={() => setCurrentPage((p) => p - 1)}
          >
            &larr; {t('pagination.prev')}
          </Button>
          <span className="mx-2">
            {t('pagination.page')} {page} {t('pagination.of')} {total_pages}
          </span>
          <Button
            size="xs"
            disabled={page === total_pages || isFetching}
            onClick={() => setCurrentPage((p) => p + 1)}
          >
            {t('pagination.next')} &rarr;
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col overflow-visible">
      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-1 px-3 flex-none">
        <div className="flex gap-x-2 ml-auto">
          {hasPermission('pipeline:add') && (
            <>
              {/* Keep this stable element identifier. */}
              <button
                data-testid="create-pipeline-button"
                onClick={showConfirmModal}
                className="flex items-center gap-4 p-2 bg-transparent border-none cursor-pointer hover:bg-gray-50 rounded-sm transition-colors duration-200"
              >
                <div className="w-8 h-8 bg-primary-200 rounded-md flex items-center justify-center">
                  <Plus size={50} className="text-primary" strokeWidth={2.5} />
                </div>
                <span className="text-base font-medium text-primary-600">
                  {t('pipeline.actions.createPipeline')}
                </span>
              </button>
            </>
          )}
          {hasPermission('pipeline:add') && (
            <Button
              className="bg-primary"
              onClick={() => setUploadDrawer(true)}
            >
              {t('pipeline.actions.uploadPipeline')}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:justify-between sm:flex-row gap-2 my-5">
        <div className="flex items-center gap-2 flex-row">
          {isFetching && (
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary"></div>
              <span>{t('pipeline.search.Searching')}</span>
            </div>
          )}
          {searchQuery && searchQuery.length === 1 && (
            <div className="text-xs text-gray-500">
              {t('pipeline.search.typeAtLeastTwoChars')}
            </div>
          )}
          {searchQuery && searchQuery.length >= 2 && (
            <div className="text-sm text-gray-600">
              {t('pipeline.search.SearchingFor')}: "{searchQuery}"
            </div>
          )}
        </div>

        <Select
          className="w-40"
          defaultValue="all"
          value={filterValue}
          placeholder={t('createProduct.placeholderSelect')}
          onValueChange={(value) => {
            setFilterValue(value);
            setFilterField(value && value !== 'all' ? 'check_status' : '');
            setCurrentPage(1); // Reset to first page when filter changes
          }}
        >
          <SelectItem value="all">{t('pipeline.list.all')}</SelectItem>
          <SelectItem value="success">{t('pipeline.list.valid')}</SelectItem>
          <SelectItem value="failed">{t('pipeline.list.invalid')}</SelectItem>
        </Select>
      </div>

      {renderCards()}
      {renderPagination()}

      <UploadFilesModal
        isOpen={uploadModal}
        setIsOpen={setUploadModal}
        uploadSuccess={() =>
          toast.success(t('pipeline.upload.fileUpload.success'))
        }
        uploadFail={() => toast.error(t('pipeline.upload.fileUpload.error'))}
      />
      <AddPipeline
        state={drawer}
        template={template}
        onClose={() => setDrawer(false)}
        refetch={refetch}
      />
      <UploadPipeline
        state={uploadDrawer}
        template={template}
        onClose={() => setUploadDrawer(false)}
        refetch={refetch}
      />
    </div>
  );
};
