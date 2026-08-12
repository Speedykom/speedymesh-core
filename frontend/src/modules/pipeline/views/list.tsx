'use client';

/* eslint-disable */
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { usePermission } from '@/common/hooks/use-permission';
import { useModal } from '@/common/hooks/use-modal';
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
import UploadFilesModal from './upload-modal';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import { useDebounce } from 'use-debounce';
import PageHeading from '@/common/components/ui/PageHeading';
import {
  Plus,
  Upload,
  Search,
  Workflow,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import PipelineCard from '../components/PipelineCard';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { EmptyState } from '@/common/components/ui/EmptyState';

export const MyPipelines = () => {
  const { hasPermission } = usePermission();
  const { t } = useTranslation();
  const [template, setTemplate] = useState<any>();
  const [uploadModal, setUploadModal] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedPipeline, setSelectedPipeline] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('');
  const [filterField, setFilterField] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [localSearch, setLocalSearch] = useState('');
  const [successAction, setSuccessAction] = useState<
    'create' | 'delete' | null
  >(null);
  const [deletePipelineId, setDeletePipelineId] = useState<string | null>(null);
  const defaultPageSize = 6;
  const { showModal, hideModal } = useModal();

  const [debouncedSearch] = useDebounce(localSearch, 500);

  const { data, refetch, isFetching } = useGetAllPipelinesQuery({
    page: currentPage,
    pageSize: defaultPageSize,
    search: debouncedSearch.length >= 2 ? debouncedSearch : undefined,
    filter_field: filterField,
    filter_value: filterValue,
  });

  const { data: countAll } = useGetAllPipelinesQuery({ page: 1, pageSize: 1 });
  const { data: countValid } = useGetAllPipelinesQuery({
    page: 1,
    pageSize: 1,
    filter_field: 'check_text',
    filter_value: 'ValidPipeline',
  });

  const pipelineCounts = {
    all: countAll?.pagination?.total_items ?? 0,
    success: countValid?.pagination?.total_items ?? 0,
    failed:
      (countAll?.pagination?.total_items ?? 0) -
      (countValid?.pagination?.total_items ?? 0),
  };

  const pipelines = data?.data || [];
  const isEmptyState =
    data !== undefined &&
    pipelines.length === 0 &&
    !filterValue &&
    !(localSearch && localSearch.length >= 2);

  const [savePipelineAsTemplate] = useUploadTemplateMutation();

  const { data: downloadData, error: downloadError } = useDownloadPipelineQuery(
    selectedPipeline || skipToken,
    { refetchOnMountOrArgChange: true }
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [localSearch, filterValue]);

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

  const showConfirmModal = () =>
    showModal({
      title: '',
      Component: () => (
        <TemplateModal onSelect={onSelect} hideModal={hideModal} />
      ),
      props: { width: 'w-[660px]', height: 'h-auto' },
    });

  const showUploadModal = () =>
    showModal({
      title: '',
      Component: () => (
        <UploadPipeline
          hideModal={hideModal}
          refetch={refetch}
          onSuccess={() => setSuccessAction('create')}
        />
      ),
      props: { width: 'w-[500px]', height: 'h-auto' },
    });

  const showPipelineDeleteConfirmModal = (name: string) =>
    setDeletePipelineId(name);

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
    if (!res) return;
    setTemplate(res);
    setTimeout(() => {
      showModal({
        title: '',
        Component: () => (
          <AddPipeline
            template={res}
            hideModal={hideModal}
            goBack={showConfirmModal}
            refetch={refetch}
            onSuccess={() => setSuccessAction('create')}
          />
        ),
        props: { width: 'w-[660px]', height: 'h-auto' },
      });
    }, 0);
  };

  const FILTER_OPTIONS = [
    { value: '', label: t('pipeline.list.all') },
    { value: 'success', label: t('pipeline.list.valid') },
    { value: 'failed', label: t('pipeline.list.invalid') },
  ];

  const renderCards = () => {
    if (pipelines.length === 0) {
      if (isFetching) {
        return (
          <div className="bg-white rounded-[16px] border border-[#e5e7eb] min-h-[200px] flex items-center justify-center">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
          </div>
        );
      }
      if (filterValue || (localSearch && localSearch.length >= 2)) {
        return (
          <EmptyState
            icon={Workflow}
            title={
              localSearch && localSearch.length >= 2
                ? t('dataPipelines.noSearchResults', { query: localSearch })
                : t('dataPipelines.noFilterResults')
            }
            description={t('dataPipelines.tryDifferentSearch')}
          />
        );
      }

      return (
        <EmptyState
          icon={Workflow}
          title={t('dataPipelines.noPipelinesFound')}
          description={t('dataPipelines.getStartedCreating')}
        />
      );
    }

    return (
      <div
        className={
          viewMode === 'grid'
            ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
            : 'flex flex-col gap-3'
        }
        data-testid="pipelines-grid-container"
      >
        {pipelines.map((item, index) => (
          <PipelineCard
            key={index}
            name={item.name}
            checkText={item.check_text}
            checkStatus={item.check_status}
            created={item.created}
            variant={viewMode}
            onUpload={() => setUploadModal(true)}
            onDownload={() => downloadPipeline(item.name)}
            onSaveAsTemplate={() => saveAsTemplate(item.name)}
            onDelete={() => showPipelineDeleteConfirmModal(item.name)}
          />
        ))}
      </div>
    );
  };

  const renderPagination = () => {
    if (!data?.pagination?.total_items) return null;
    const { page, page_size, total_items, total_pages } = data.pagination;
    const start = (page - 1) * page_size + 1;
    const end = Math.min(page * page_size, total_items);

    const getPageNumbers = () => {
      const pages: (number | '...')[] = [];
      if (total_pages <= 7) {
        for (let i = 1; i <= total_pages; i++) pages.push(i);
      } else {
        pages.push(1);
        if (page > 3) pages.push('...');
        for (
          let i = Math.max(2, page - 1);
          i <= Math.min(total_pages - 1, page + 1);
          i++
        ) {
          pages.push(i);
        }
        if (page < total_pages - 2) pages.push('...');
        pages.push(total_pages);
      }
      return pages;
    };

    const btnBase =
      'w-9 h-9 flex items-center justify-center rounded-[8px] text-[13px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed';

    return (
      <div className="flex items-center justify-between mt-4">
        <p className="text-[13px] text-[#6b7280]">
          {t('pagination.showing')}{' '}
          <span className="font-medium text-[#1f2937]">
            {start}–{end}
          </span>{' '}
          {t('pagination.of')}{' '}
          <span className="font-medium text-[#1f2937]">{total_items}</span>{' '}
          {t('pagination.results')}
        </p>

        <div className="flex items-center gap-1">
          <button
            className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-primary hover:text-primary`}
            disabled={page === 1 || isFetching}
            onClick={() => setCurrentPage((p) => p - 1)}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          {getPageNumbers().map((p, i) =>
            p === '...' ? (
              <span
                key={`ellipsis-${i}`}
                className="w-9 h-9 flex items-center justify-center text-[13px] text-[#6b7280]"
              >
                …
              </span>
            ) : (
              <button
                key={p}
                onClick={() => setCurrentPage(p)}
                disabled={isFetching}
                className={`${btnBase} ${
                  p === page
                    ? 'bg-primary text-white border border-primary'
                    : 'bg-white border border-[#e5e7eb] text-[#1f2937] hover:border-primary hover:text-primary'
                }`}
              >
                {p}
              </button>
            )
          )}

          <button
            className={`${btnBase} border border-[#e5e7eb] bg-white text-[#6b7280] hover:border-primary hover:text-primary`}
            disabled={page === total_pages || isFetching}
            onClick={() => setCurrentPage((p) => p + 1)}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
      <PageHeading
        title={t('topbar.dataPipelines')}
        subtitle={t('dataPipelines.pageSubtitle')}
        className="mb-0"
      />

      {/* ── Search + Filter + Actions ── */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#9ca3af] pointer-events-none" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder={t('topbar.searchDataPipelines')}
            className="w-full h-[41px] pl-10 pr-10 bg-white border border-[#e5e7eb] rounded-[10px] text-[14px] text-[#1f2937] placeholder:text-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
          />
          {isFetching && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary" />
            </div>
          )}
        </div>

        {hasPermission('pipeline:add') && (
          <>
            {/* Keep this stable element identifier. */}
            <button
              data-testid="create-pipeline-button"
              onClick={showConfirmModal}
              className="flex items-center gap-2 h-[40px] px-5 bg-primary hover:bg-primary-hover text-white text-[14px] rounded-[10px] transition-colors whitespace-nowrap"
            >
              <Plus className="w-[18px] h-[18px]" />
              {t('pipeline.actions.createPipeline')}
            </button>
            <button
              onClick={() => showUploadModal()}
              className="flex items-center gap-2 h-[40px] px-5 bg-white border border-[#e5e7eb] text-[#1f2937] text-[14px] rounded-[10px] hover:bg-gray-50 transition-colors whitespace-nowrap"
            >
              <Upload className="w-[18px] h-[18px]" />
              {t('pipeline.actions.uploadPipeline')}
            </button>
          </>
        )}

        <FilterPanel
          activeCount={selectedFilter ? 1 : 0}
          onClear={() => {
            setSelectedFilter('');
            setFilterField('');
            setFilterValue('');
            setCurrentPage(1);
          }}
          label={t('dataPipelines.filters')}
          clearLabel={t('adminsManagement.filterClear')}
          sections={[
            {
              type: 'radio-list',
              label: t('dataPipelines.filters'),
              value: selectedFilter,
              onChange: (v) => {
                setSelectedFilter(v);
                if (v === 'success') {
                  setFilterField('check_text');
                  setFilterValue('ValidPipeline');
                } else if (v === 'failed') {
                  setFilterField('check_text__ne');
                  setFilterValue('ValidPipeline');
                } else {
                  setFilterField('');
                  setFilterValue('');
                }
                setCurrentPage(1);
              },
              options: FILTER_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
                count:
                  opt.value === ''
                    ? pipelineCounts.all
                    : opt.value === 'success'
                      ? pipelineCounts.success
                      : pipelineCounts.failed,
                dot:
                  opt.value === 'success'
                    ? '#059669'
                    : opt.value === 'failed'
                      ? '#ef4444'
                      : null,
              })),
            },
          ]}
        />

        <GridListToggle value={viewMode} onChange={setViewMode} />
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

      {deletePipelineId && (
        <DeletePipeline
          taskId={deletePipelineId}
          hideModal={() => setDeletePipelineId(null)}
          onDeleteSuccess={() => setSuccessAction('delete')}
        />
      )}

      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`pipeline.actionSuccess.${successAction}`)}
          message={
            successAction === 'create'
              ? t('pipeline.add.pipelineCreatedSuccessfully')
              : t('pipeline.delete.successMessage')
          }
          confirmLabel={t('pipeline.actionSuccess.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
};
