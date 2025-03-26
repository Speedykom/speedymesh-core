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
import { HiUserGroup } from 'react-icons/hi';
import Image from 'next/image';
import UploadFilesModal from './upload-modal';
import { PipelineData } from '../interface';
import { LuUploadCloud } from 'react-icons/lu';
import { MdAddBox } from 'react-icons/md';
import { FaRegEdit, FaUsers } from 'react-icons/fa';

export const MyPipelines = () => {
  const router = useRouter();

  const { hasPermission } = usePermission();
  const [template, setTemplate] = useState<any>();
  const [drawer, setDrawer] = useState<boolean>(false);
  const [uploadDrawer, setUploadDrawer] = useState<boolean>(false);
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [uploadModal, setUploadModal] = useState<boolean>(false);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [selectedItem, setSelectedItem] = useState<PipelineData>();

  const defaultPageSize = 6;
  const formatPipelineDate = (timestamp: string) => {
    if (timestamp.includes('T')) {
      return timestamp.split('T')[0];
    }
    return timestamp.split(' ')[0];
  };

  const formatPipelineTime = (timestamp: string) => {
    if (timestamp.includes('T')) {
      return timestamp.split('T')[1]?.split('.')[0];
    }
    return timestamp.split(' ')[1]?.split('.')[0];
  };
  const close = () => {
    setDrawer(false);
    setTemplate(null);
  };

  const open = () => {
    setDrawer(true);
  };

  const onSelect = (res: any) => {
    if (res) open();
    setTemplate(res);
  };

  const uploadClose = () => {
    setUploadDrawer(false);
  };
  const { showModal, hideModal } = useModal();

  const [searchInput, setSearchInput] = useState<string>('');

  const { data, refetch } = useGetAllPipelinesQuery(searchInput);

  const [savePipelineAsTemplate] = useUploadTemplateMutation();

  const [selectedPipeline, setSelectedPipeline] = useState<string>('');
  const { data: downloadData, error: downloadError } = useDownloadPipelineQuery(
    selectedPipeline || skipToken,
    {
      refetchOnMountOrArgChange: true,
    }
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

  function handleRedirect() {
    if (selectedItem) {
      router.push(
        `/pipelines/${encodeURIComponent(selectedItem?.name as string)}`
      );
    }
  }
  const showConfirmModal = () =>
    showModal({
      title: t('hopTemplate'),
      Component: () => (
        <div data-testid="delete-chart-modal">
          <div className="mb-6">
            <TemplateModal onSelect={onSelect} hideModal={hideModal} />
          </div>
        </div>
      ),
    });

  const showPipelineDeleteConfirmModal = (name: string) =>
    showModal({
      title: `${t('deletePipeline.title')} ${name}`,
      Component: () => (
        <div data-testid="delete-chart-modal">
          <div className="mb-6">
            <DeletePipeline hideModal={hideModal} taskId={name} />
          </div>
        </div>
      ),
    });

  const showUploadModal = () => {
    setUploadDrawer(true);
  };
  const renderPagination = () => {
    if (!defaultPageSize || !data?.data || data?.data?.length == 0) return null;

    const totalPages = Math.ceil(data.data.length / defaultPageSize);
    const startItem = (currentPage - 1) * defaultPageSize + 1;
    const endItem = Math.min(currentPage * defaultPageSize, data.data.length);

    return (
      <div className="flex justify-end items-center mt-4">
        <UploadFilesModal
          isOpen={uploadModal}
          setIsOpen={setUploadModal}
          uploadSuccess={handleRedirect}
        />
        <div className="mr-4">
          {t('showing')} {startItem} – {endItem} {t('of')} {data?.data?.length}
        </div>
        <div className="flex space-x-2 p-2">
          <Button
            variant="primary"
            size="xs"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage(currentPage - 1)}
          >
            &larr; {t('prev')}
          </Button>
          <Button
            variant="primary"
            size="xs"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage(currentPage + 1)}
          >
            {t('next')} &rarr;
          </Button>
        </div>
      </div>
    );
  };

  const renderTableData = () => {
    const startIndex = (currentPage - 1) * defaultPageSize;
    const endIndex = startIndex + defaultPageSize;
    const visiblePipelines = defaultPageSize
      ? data?.data.slice(startIndex, endIndex)
      : data?.data;

    return visiblePipelines?.map((item, index) => {
      return (
        <Card key={index} className="w-[360px] space-y-1 p-4">
          <div className="flex flex-row">
            <div className="basis-5/6">
              <p
                className="font-semibold text-xl cursor-pointer"
                onClick={() => {
                  router.push(`/pipelines/${encodeURIComponent(item?.name)}`);
                }}
              >
                {item.name}
              </p>
              <p className="text-gray-500 text-sm">{'location'}</p>
            </div>
            <div className="absolute top-2 right-2">
              <Image
                src={'/data-pipeline-icon.png'}
                width="30"
                height="30"
                alt="data pipeline icon"
              />
            </div>
          </div>
          <div className="py-4">
            <div>
              <p className="text-sm text-gray-500 flex items-center gap-x-1">
                <FaUsers className="w-4 h-4 mr-1" />
                <span className="font-bold">1</span>
                {t('dataPipelines.consumers')}
              </p>
              <p className="text-gray-500 text-sm flex items-center">
                <FaRegEdit className="w-4 h-4 mr-1" />
                {t('dataPipelines.lastUpdate')} {'07/11/2024 21:50'}
              </p>
            </div>
            <div className="flex flex-row gap-x-1 items-center">
              <HiUserGroup size={'20'} className="text-gray-500" />
              <span className="text-gray-500 text-sm">{'Group Name'}</span>
            </div>
            <div>
              <p className="text-gray-500 text-sm">
                {t('Creation date')}: {formatPipelineDate(item.created)}
              </p>
              <p className="text-gray-500 text-sm">
                {t('At')}: {formatPipelineTime(item.created)} UTC
              </p>
            </div>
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
              className="!p-[0.5rem] !my-2"
            />
            <div className="flex flex-row flex-wrap gap-3 mx-3 justify-center !mt-3 !mb-0">
              <Button
                className="flex-shrink-0 w-[150px] flex-grow bg-primary px-4 py-2"
                onClick={() => saveAsTemplate(item?.name)}
                disabled={item?.check_status === 'failed'}
              >
                <span className="text-[0.8em]">{t('dataPipelines.saveBtn')}</span>
              </Button>
              <div className="flex flex-shrink-0 flex-row gap-1">
                <Button
                  variant="light"
                  className="border rounded-md px-2 py-1"
                  onClick={() => {
                    setUploadModal(true);
                  }}
                  data-tooltip-id="upload-btn-pipeline"
                  data-tooltip-content={t('tooltipUploadPipeline')}
                >
                  <LuUploadCloud className="text-2xl text-green-600" />
                </Button>
                <Button
                  variant="light"
                  className="border rounded-md px-2 py-1"
                  onClick={() => downloadPipeline(item?.name)}
                  data-tooltip-id="download-btn-pipeline"
                  data-tooltip-content={t('tooltipDownloadPipeline')}
                >
                  <CiSaveDown2 className="text-3xl text-green-600" />
                  {/* TO CHECK CSS */}
                </Button>
                <Button
                  variant="light"
                  className="border rounded-md px-2 py-1"
                  onClick={() => showPipelineDeleteConfirmModal(item?.name)}
                  data-tooltip-id="delete-btn-pipeline"
                  data-tooltip-content={t('tooltipDeletePipeline')}
                >
                  <RiDeleteBin6Line className="text-2xl text-green-600" />
                  {/* TO CHECK CSS */}
                </Button>
              </div>
            </div>
          </div>
          <Tooltip id="delete-btn-pipeline" />
          <Tooltip id="download-btn-pipeline" />
          <Tooltip id="upload-btn-pipeline" />
        </Card >
      );
    });
  };

  const saveAsTemplate = (name: string) => {
    savePipelineAsTemplate(name).then((res: any) => {
      if (res.error) {
        toast.error(`${t('savePipelineAsTemplate.errorMessage')}`, {
          position: 'top-right',
        });
      } else {
        toast.success(`${t('savePipelineAsTemplate.successMessage')}`, {
          position: 'top-right',
        });
      }
    });
  };

  const downloadPipeline = (name: string) => {
    setSelectedPipeline(name);
  };
  return (
    <div className="">
      <TextInput
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        icon={RiSearchLine}
        className="relative py-1 top-[-90px] max-w-md z-50"
        placeholder={t('dataProduct.searchPlaceholder')}
      />
      <nav className="mb-5 flex justify-between items-center">
        <div>
          <h2 className="text-3xl">{t('dataPipelines.title')} </h2>
        </div>
      </nav>
      <div className="flex flex-row justify-end gap-x-2">
        <div className="flex gap-x-1">
          {hasPermission('pipeline:add') && (
            <div>
              <div
                onClick={showConfirmModal}
                className="flex flex-row cursor-pointer"
              >
                <MdAddBox size={40} color="00764B" className="rounded-md" />
                <Button variant="light" className=" border-0 w-32">
                  {t('createPipeline')}
                </Button>
              </div>
            </div>
          )}
          {hasPermission('pipeline:add') && (
            <Button className="bg-primary border-0" onClick={showUploadModal}>
              {t('uploadPipeline')}
            </Button>
          )}
        </div>
        <div>
          <Select
            defaultValue=""
            placeholder={t('dataPipelines.filterPlaceholder')}
            className="w-32"
          >
            <SelectItem value="1">Consumers(s)</SelectItem>
            <SelectItem value="2">Last Update</SelectItem>
            <SelectItem value="3">Valid</SelectItem>
            <SelectItem value="3">Invalid</SelectItem>
          </Select>
        </div>
      </div>
      <div>
        <div className="flex flex-row gap-4 flex-wrap my-4">
          {renderTableData()}
        </div>
        {renderPagination()}
      </div>
      <AddPipeline
        state={drawer}
        template={template}
        onClose={close}
        refetch={refetch}
      />
      <UploadPipeline
        state={uploadDrawer}
        template={template}
        onClose={uploadClose}
        refetch={refetch}
      />
    </div>
  );
};
