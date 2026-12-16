'use client';

/* eslint-disable */
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { selectTourFilterOpenRequest } from '@/common/redux/TourSlice';
import { useTourWindow } from '@/common/components/tour/useTourWindow';
import { usePermission } from '@/common/hooks/use-permission';
import {
  useGetAllPipelinesQuery,
  useDownloadPipelineQuery,
  useUploadTemplateMutation,
} from '../pipeline';
import { DeletePipeline } from './delete';
import { CreatePipelineModal } from './CreatePipelineModal';
import { skipToken } from '@reduxjs/toolkit/query/react';
import UploadFilesModal from './upload-modal';
import { UploadPipeline } from './upload';
import { SearchInput } from '@/common/components/ui/SearchInput';
import ConfirmationModal from '@/common/components/ui/ConfirmationModal';
import PageHeading from '@/common/components/ui/PageHeading';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import { useErrorFlash } from '@/common/hooks/use-error-flash';
import { FileCode, Paperclip, Workflow } from 'lucide-react';
import PipelineCard from '../components/PipelineCard';
import GridListToggle from '@/common/components/ui/GridListToggle';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Pagination from '@/common/components/ui/Pagination';
import { PageLoader } from '@/common/components/ui/PageLoader';
import Modal from '@/common/components/ui/Modal';
import ListSearchResults from '@/modules/search/components/ListSearchResults';
import { MIN_QUERY_LENGTH } from '@/modules/search/components/SearchPalette';
import {
  listingRefetch,
  normalizeListQuery,
} from '@/modules/search/utils/listSearch';

const SUCCESS_MESSAGE_KEYS = {
  create: 'pipeline.add.pipelineCreatedSuccessfully',
  delete: 'pipeline.delete.successMessage',
  template: 'pipeline.saveAsTemplate.successMessage',
  upload: 'pipeline.upload.fileUpload.success',
  pipelineUpload: 'pipeline.upload.fileUpload.pipelineUploadSuccess',
} as const;
import Button from '@/common/components/ui/Button';

export const MyPipelines = ({ header }: { header?: React.ReactNode }) => {
  const { hasPermission } = usePermission();
  const { t } = useTranslation();
  // The guided tour opens the filters on its filter step.
  const tourWantsFilterOpen = useSelector(selectTourFilterOpenRequest);
  // The tour can open the create window itself, and ends a walkthrough of it
  // when it is saved or closed.
  const tourWindow = useTourWindow('create-pipeline');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [uploadModal, setUploadModal] = useState(false);
  const [pipelineUploadModal, setPipelineUploadModal] = useState(false);
  const [pipelineUploadLoading, setPipelineUploadLoading] = useState(false);
  const [pipelineUploadCanSubmit, setPipelineUploadCanSubmit] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedPipeline, setSelectedPipeline] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('');
  const [filterField, setFilterField] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState('');
  const [successAction, setSuccessAction] = useState<
    'create' | 'delete' | 'template' | 'upload' | 'pipelineUpload' | null
  >(null);
  const [deletePipelineId, setDeletePipelineId] = useState<string | null>(null);
  const [alertError, setAlertErrorState] = useState<string | null>(null);
  const { flashKey, flashClassName, triggerFlash } = useErrorFlash();
  const setAlertError = (message: string) => {
    setAlertErrorState(message);
    triggerFlash();
  };
  const defaultPageSize = 6;

  // A query goes to the global search, which lists the caller's own
  // pipelines as this page does; without one the page keeps its listing.
  const query = normalizeListQuery(search);
  const searching = query.length >= MIN_QUERY_LENGTH;
  const { data, refetch, isFetching } = useGetAllPipelinesQuery(
    {
      page: currentPage,
      pageSize: defaultPageSize,
      search: query.length >= 2 ? query : undefined,
      filter_field: filterField,
      filter_value: filterValue,
    },
    { skip: searching }
  );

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
    query.length < 2;

  const [savePipelineAsTemplate] = useUploadTemplateMutation();

  const { data: downloadData, error: downloadError } = useDownloadPipelineQuery(
    selectedPipeline || skipToken,
    { refetchOnMountOrArgChange: true }
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [search, filterValue]);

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
      setAlertError(t('dataPipelines.pipelineDownloadFailed'));
    }
  }, [downloadData, downloadError, selectedPipeline]);

  const showUploadModal = () => setUploadModal(true);

  const showPipelineDeleteConfirmModal = (name: string) =>
    setDeletePipelineId(name);

  const saveAsTemplate = (name: string) => {
    savePipelineAsTemplate(name).then((res: any) => {
      if (res.error) {
        setAlertError(t('pipeline.saveAsTemplate.errorMessage'));
      } else {
        setSuccessAction('template');
      }
    });
  };

  const downloadPipeline = (name: string) => setSelectedPipeline(name);

  const FILTER_OPTIONS = [
    { value: '', label: t('pipeline.list.all') },
    { value: 'success', label: t('pipeline.list.valid') },
    { value: 'failed', label: t('pipeline.list.invalid') },
  ];

  const renderCards = () => {
    if (pipelines.length === 0) {
      if (isFetching) {
        return (
          <div className="bg-white rounded-[16px] border border-gray-200 min-h-[200px] flex items-center justify-center">
            <PageLoader />
          </div>
        );
      }
      if (filterValue || query.length >= 2) {
        return (
          <EmptyState
            icon={Workflow}
            title={
              query.length >= 2
                ? t('dataPipelines.noSearchResults', { query })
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

  return (
    <div className="h-full flex flex-col overflow-visible gap-6">
      {header ?? (
        <PageHeading
          title={t('topbar.dataPipelines')}
          subtitle={t('dataPipelines.pageSubtitle')}
          className="mb-0"
        />
      )}

      {alertError && (
        <InlineAlert
          key={flashKey}
          variant="error"
          message={alertError}
          onDismiss={() => setAlertErrorState(null)}
          className={flashClassName}
        />
      )}

      {/* ── Search + Filter + Actions ── */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 mb-6">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t('topbar.searchDataPipelines')}
          debounceMs={500}
          minChars={2}
          isLoading={isFetching}
        />

        {/* Every control gets its own full-width row on mobile, same
            treatment as the data products toolbar — "Create Pipeline" /
            "Upload Pipeline" can't be squeezed into shared/half-width rows
            without overflowing. Reverts to one natural-width row from sm: up. */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 w-full sm:w-auto">
          {hasPermission('pipeline:add') && (
            <>
              {/* Keep this stable element identifier. */}
              <Button
                variant="primary"
                size="lg"
                icon={Workflow}
                data-testid="create-pipeline-button"
                onClick={() => setCreateModalOpen(true)}
                className="w-full sm:w-auto"
              >
                {t('pipeline.actions.createPipeline')}
              </Button>
              <Button
                variant="neutral"
                size="lg"
                icon={FileCode}
                data-testid="upload-pipeline-button"
                onClick={() => setPipelineUploadModal(true)}
                className="w-full sm:w-auto"
              >
                {t('pipeline.actions.uploadPipeline')}
              </Button>
              <Button
                variant="neutral"
                size="lg"
                icon={Paperclip}
                onClick={() => showUploadModal()}
                className="w-full sm:w-auto"
              >
                {t('pipeline.actions.uploadExternalFiles')}
              </Button>
            </>
          )}

          <FilterPanel
            className={searching ? 'hidden' : 'w-full sm:w-auto'}
            testId="pipelines-filter"
            forceOpen={tourWantsFilterOpen}
            activeCount={selectedFilter ? 1 : 0}
            onClear={() => {
              setSelectedFilter('');
              setFilterField('');
              setFilterValue('');
              setCurrentPage(1);
            }}
            label={t('dataPipelines.filters')}
            clearLabel={t('buttons.clear')}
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

          {!searching && (
            <div className="w-full sm:w-auto">
              <GridListToggle value={viewMode} onChange={setViewMode} stretch />
            </div>
          )}
        </div>
      </div>

      {searching ? (
        <ListSearchResults q={query} type="pipeline" />
      ) : (
        <div data-testid="pipelines-list">{renderCards()}</div>
      )}
      <Pagination
        className={searching ? 'hidden' : 'mt-4'}
        currentPage={currentPage}
        totalItems={data?.pagination?.total_items ?? 0}
        pageSize={data?.pagination?.page_size ?? defaultPageSize}
        onPageChange={setCurrentPage}
        isLoading={isFetching}
      />

      <CreatePipelineModal
        isOpen={createModalOpen || tourWindow.shown}
        onClose={() => {
          // The tour opened it and closes it when it moves on.
          if (tourWindow.shown) return;
          setCreateModalOpen(false);
          tourWindow.end();
        }}
        refetch={listingRefetch(searching, refetch)}
        onSuccess={() => {
          setSuccessAction('create');
          tourWindow.end();
        }}
      />

      <UploadFilesModal
        isOpen={uploadModal}
        setIsOpen={setUploadModal}
        uploadSuccess={() => setSuccessAction('upload')}
        uploadFail={() => setAlertError(t('pipeline.upload.fileUpload.error'))}
      />

      <Modal
        isOpen={pipelineUploadModal}
        onClose={() => {
          if (!pipelineUploadLoading) setPipelineUploadModal(false);
        }}
        title={t('pipeline.actions.uploadPipeline')}
        maxWidth="600px"
        closeOnEscape={!pipelineUploadLoading}
        closeOnOverlayClick={!pipelineUploadLoading}
        closeOnCloseButton={!pipelineUploadLoading}
        footer={
          <>
            <Button
              variant="neutral"
              size="lg"
              onClick={() => setPipelineUploadModal(false)}
              disabled={pipelineUploadLoading}
            >
              {t('buttons.cancel')}
            </Button>
            <Button
              type="submit"
              form="upload-pipeline-form"
              variant="primary"
              size="lg"
              loading={pipelineUploadLoading}
              disabled={!pipelineUploadCanSubmit || pipelineUploadLoading}
            >
              {t('pipeline.upload.fileUpload.upload')}
            </Button>
          </>
        }
      >
        <UploadPipeline
          hideModal={() => setPipelineUploadModal(false)}
          refetch={refetch}
          onSuccess={() => setSuccessAction('pipelineUpload')}
          onUploadingChange={setPipelineUploadLoading}
          onSubmitStateChange={setPipelineUploadCanSubmit}
        />
      </Modal>

      {deletePipelineId && (
        <DeletePipeline
          taskId={deletePipelineId}
          hideModal={() => setDeletePipelineId(null)}
          onDeleteSuccess={() => setSuccessAction('delete')}
          onDeleteError={(message) => setAlertError(message)}
        />
      )}

      {successAction && (
        <ConfirmationModal
          variant="success"
          solidIcon
          title={t(`pipeline.actionSuccess.${successAction}`)}
          message={t(SUCCESS_MESSAGE_KEYS[successAction])}
          confirmLabel={t('buttons.close')}
          onClose={() => setSuccessAction(null)}
        />
      )}
    </div>
  );
};
