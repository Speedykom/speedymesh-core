/* eslint-disable */
import {
  Button,
  Card,
  Callout,
  TextInput,
  Select,
  SelectItem,
} from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { usePermission } from '@/common/hooks/use-permission';
import { useModal } from '@/common/hooks/use-modal';
import { useRouter } from 'next/router';
import { Tooltip } from 'react-tooltip';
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
import { RiDeleteBin6Line, RiSearchLine } from 'react-icons/ri';
import { CiSaveDown2 } from 'react-icons/ci';
import { IoIosWarning } from 'react-icons/io';
import { IoCheckmarkCircle } from 'react-icons/io5';
import { LuUploadCloud } from 'react-icons/lu';
import { MdAddBox } from 'react-icons/md';
import Image from 'next/image';
import UploadFilesModal from './upload-modal';
import { PipelineData } from '../interface';

export const MyPipelines = () => {
  const router = useRouter();
  const { hasPermission } = usePermission();
  const { t } = useTranslation();

  const [template, setTemplate] = useState<any>();
  const [drawer, setDrawer] = useState(false);
  const [uploadDrawer, setUploadDrawer] = useState(false);
  const [uploadModal, setUploadModal] = useState(false);
  const [selectedPipeline, setSelectedPipeline] = useState('');
  const [filterValue, setFilterValue] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedItem, setSelectedItem] = useState<PipelineData>();

  const defaultPageSize = 6;
  const { showModal, hideModal } = useModal();
  const { data, refetch } = useGetAllPipelinesQuery(searchInput);
  const [savePipelineAsTemplate] = useUploadTemplateMutation();
  const { data: downloadData, error: downloadError } = useDownloadPipelineQuery(
    selectedPipeline || skipToken,
    { refetchOnMountOrArgChange: true }
  );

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
      toast.error(t('pipelineDownloadFailed'), { position: 'top-right' });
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
      title: `${t('deletePipeline.title')} ${name}`,
      Component: () => <DeletePipeline hideModal={hideModal} taskId={name} />,
    });

  const saveAsTemplate = (name: string) => {
    savePipelineAsTemplate(name).then((res: any) => {
      if (res.error) {
        toast.error(t('savePipelineAsTemplate.errorMessage'), {
          position: 'top-right',
        });
      } else {
        toast.success(t('savePipelineAsTemplate.successMessage'), {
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

    // Filter pipelines based on filterValue
    const filteredPipelines = pipelines.filter((pipeline) => {
      if (filterValue === '1') {
        return pipeline.check_text === 'ValidPipeline';
      }
      if (filterValue === '0') {
        return pipeline.check_text !== 'ValidPipeline';
      }
      return true; // Show all if no filter
    });

    const startIndex = (currentPage - 1) * defaultPageSize;
    const visible = filteredPipelines.slice(
      startIndex,
      startIndex + defaultPageSize
    );
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 my-4">
        {visible.map((item, index) => (
          <Card key={index} className="w-full p-4 space-y-2">
            <div className="flex justify-between items-center">
              <h3
                className="text-lg font-semibold cursor-pointer"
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
                {t('Creation date')}: {formatDate(item.created)}
              </p>
            )}
            {item && item.created && (
              <p className="text-sm text-gray-500">
                {t('At')}: {formatTime(item.created)} UTC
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
            />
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
                <LuUploadCloud className="text-xl text-green-600" />
              </Button>
              <Button
                variant="light"
                onClick={() => downloadPipeline(item.name)}
              >
                <CiSaveDown2 className="text-xl text-green-600" />
              </Button>
              <Button
                variant="light"
                onClick={() => showPipelineDeleteConfirmModal(item.name)}
              >
                <RiDeleteBin6Line className="text-xl text-red-500" />
              </Button>
            </div>
          </Card>
        ))}
      </div>
    );
  };
  const renderPagination = () => {
    if (!data?.data?.length) return null;
    const totalPages = Math.ceil(data.data.length / defaultPageSize);
    const start = (currentPage - 1) * defaultPageSize + 1;
    const end = Math.min(currentPage * defaultPageSize, data.data.length);

    return (
      <div className="flex flex-col sm:flex-row justify-between items-center mt-4 space-y-2 sm:space-y-0">
        <div className="text-sm">
          {t('showing')} {start} – {end} {t('of')} {data.data.length}
        </div>
        <div className="flex gap-2">
          <Button
            size="xs"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => p - 1)}
          >
            &larr; {t('prev')}
          </Button>
          <Button
            size="xs"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => p + 1)}
          >
            {t('next')} &rarr;
          </Button>
        </div>
      </div>
    );
  };
  return (
    <div className="px-4">
      <div className="flex flex-col md:flex-row md:justify-between md:items-center mt-4 mb-2 gap-2">
        <h2 className="text-2xl font-semibold">{t('dataPipelines.title')}</h2>
        <div className="flex gap-x-2">
          {hasPermission('pipeline:add') && (
            <div className="flex items-center gap-2">
              <MdAddBox size={30} color="#00764B" />
              <Button variant="light" onClick={showConfirmModal}>
                {t('createPipeline')}
              </Button>
            </div>
          )}
          {hasPermission('pipeline:add') && (
            <Button
              className="bg-primary"
              onClick={() => setUploadDrawer(true)}
            >
              {t('uploadPipeline')}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:justify-between sm:flex-row gap-2 my-5">
        <TextInput
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          icon={RiSearchLine}
          placeholder={t('dataProduct.searchPlaceholder')}
          className="w-full md:w-96"
        />
        <Select
          className="w-40"
          defaultValue=""
          value={filterValue}
          placeholder={t('createProduct.placeholderSelect')}
          onValueChange={(value) => {
            setFilterValue(value);
            setCurrentPage(1); // Reset to first page when filter changes
          }}
        >
          <SelectItem value="2">{t('listPipeline.all')}</SelectItem>
          <SelectItem value="1">{t('listPipeline.valid')}</SelectItem>
          <SelectItem value="0">{t('listPipeline.invalid')}</SelectItem>
        </Select>
      </div>

      {renderCards()}
      {renderPagination()}

      <UploadFilesModal
        isOpen={uploadModal}
        setIsOpen={setUploadModal}
        uploadSuccess={() => toast.success(t('FileUploadSuccess'))}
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
