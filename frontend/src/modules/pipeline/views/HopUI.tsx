import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  ArrowsPointingOutIcon,
  ArrowsPointingInIcon,
  InformationCircleIcon,
  ArrowPathIcon,
  ExclamationCircleIcon,
  DocumentTextIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@tremor/react';
import { useTranslation } from 'react-i18next';
import { useGetHopAvailabilityQuery } from '../hop';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { toast } from 'react-toastify';

interface HopUIProps {
  name: string;
}

export const HopUI = ({ name }: HopUIProps) => {
  const { t } = useTranslation();
  const router = useRouter();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [iframeLoading, setIframeLoading] = useState<boolean>(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const {
    data,
    isLoading: pipelineLoading,
    refetch: pipelineQueryRefetch,
  } = useGetPipelineQuery(name, {
    refetchOnMountOrArgChange: true,
  });
  const {
    data: hopData,
    error,
    isLoading: hopLoading,
  } = useGetHopAvailabilityQuery();

  const [updatePipeline] = useUpdatePipelineMutation();
  const [isSaving, setIsSaving] = useState(false);

  const iframeUrl = hopData?.hop_web_ui_url || '';

  useEffect(() => {
    setIframeLoading(Boolean(iframeUrl));
  }, [iframeUrl]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  useEffect(() => {
    if (isFullscreen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isFullscreen]);

  const navigateToPipelines = () => {
    router.push('/pipelines');
  };

  const handleRefresh = () => {
    setIframeLoading(true);
    try {
      pipelineQueryRefetch?.();
    } catch {}

    setTimeout(() => {
      if (!iframeRef.current || !iframeUrl) {
        setIframeLoading(false);
        return;
      }

      const [withoutHash, ...hashParts] = iframeUrl.split('#');
      const hash = hashParts.length ? `#${hashParts.join('#')}` : '';

      const separator = withoutHash.includes('?') ? '&' : '?';
      const newSrc = `${withoutHash}${separator}__refresh_ts=${Date.now()}${hash}`;

      try {
        iframeRef.current.src = newSrc;
      } catch {
        setIframeLoading(false);
      }
    }, 3000);
  };

  const handleSave = async () => {
    if (!data) {
      toast.error(t('pipeline.toast.noPipelineData'), {
        position: 'top-right',
      });
      return;
    }

    setIsSaving(true);
    try {
      const response = await updatePipeline({
        name: data.name ?? 'Pipeline Name',
        created: data.created ?? new Date().toISOString(),
        description: data.description ?? '',
      });

      if ('data' in response && response.data.status === 'success') {
        toast.success(t('pipeline.toast.pipelineSaved'), {
          position: 'top-right',
        });
      } else {
        toast.error(t('pipeline.toast.pipelineSaveFailed'), {
          position: 'top-right',
        });
      }
    } catch (e) {
      toast.error(t('pipeline.toast.pipelineSaveError'), {
        position: 'top-right',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (hopLoading || pipelineLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-white">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4" />
          <p className="text-gray-600 text-lg font-medium">
            {t('common.loading')}
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="text-center bg-red-50 border border-red-200 rounded-lg p-6 max-w-md shadow-sm">
          <div className="text-red-500 mb-4">
            <svg
              className="w-12 h-12 mx-auto"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <p className="text-red-600 mb-4 text-lg font-medium">
            {t('addProcess.errorMessage')}
          </p>
          <div className="flex gap-2 justify-center">
            <Button
              icon={ArrowPathIcon}
              onClick={handleRefresh}
              className="bg-blue-500 hover:bg-blue-600 text-white border-0"
              disabled={iframeLoading}
            >
              {t('pipeline.refresh')}
            </Button>
            <Button
              icon={ArrowLeftIcon}
              onClick={navigateToPipelines}
              className="bg-blue-100 hover:bg-blue-200 border border-blue-300 text-blue-700"
            >
              {t('pipeline.backToPipelines')}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 top-0 left-0 z-[9999] bg-white w-screen h-screen overflow-hidden">
        {/* Full-screen iframe displaying Hop web UI */}
        {iframeUrl ? (
          <iframe
            ref={iframeRef}
            src={iframeUrl}
            className="w-full h-full border-none"
            onLoad={() => setIframeLoading(false)}
            title={name}
          />
        ) : (
          <div className="flex items-center justify-center w-full h-full bg-gray-50">
            <div className="text-center">
              <ExclamationCircleIcon className="w-12 h-12 mx-auto text-red-500 mb-3" />
              <p className="text-gray-700 font-medium mb-3">
                {t('hop.noContentAvailable')}
              </p>
            </div>
          </div>
        )}

        {/* Action buttons for full-screen mode: Save, Refresh, Back, Exit Full-screen */}
        <div className="absolute bottom-6 left-6 flex flex-wrap items-center gap-3 z-[10000]">
          <Button
            icon={CheckCircleIcon}
            onClick={handleSave}
            disabled={pipelineLoading || isSaving || !data}
            className="bg-green-500 hover:bg-green-600 text-white border-0 shadow-md"
          >
            {isSaving ? t('common.saving') : t('common.save')}
          </Button>

          <Button
            icon={ArrowPathIcon}
            onClick={handleRefresh}
            className="bg-white/90 hover:bg-white border border-gray-300 text-gray-700 shadow-md backdrop-blur-sm"
            disabled={iframeLoading}
          >
            {t('pipeline.refresh')}
          </Button>

          <Button
            icon={ArrowLeftIcon}
            onClick={navigateToPipelines}
            className="bg-blue-100/90 hover:bg-blue-200 border border-blue-300 text-blue-700 shadow-md backdrop-blur-sm"
          >
            {t('pipeline.backToPipelines')}
          </Button>

          <Button
            icon={ArrowsPointingInIcon}
            onClick={() => setIsFullscreen(false)}
            className="bg-gray-900/90 hover:bg-gray-800 text-white border-0 shadow-md backdrop-blur-sm"
          >
            {t('hop.closeFullScreen')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <nav className="mb-5 flex justify-between items-center px-4 md:px-8">
        <div className="flex items-start gap-4">
          <div className="flex items-center gap-2">
            <DocumentTextIcon className="w-7 h-7 text-blue-500" />
            <div>
              <h2 className="text-3xl font-semibold leading-tight">
                Pipeline : {name}
              </h2>
              <div className="mt-1 flex items-center gap-2">
                <InformationCircleIcon className="w-4 h-4 text-gray-400" />
                <p className="text-gray-600 text-sm">{data?.description}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center">
          <Button
            icon={CheckCircleIcon}
            onClick={handleSave}
            disabled={pipelineLoading || isSaving || !data}
            className="bg-green-500 hover:bg-green-600 text-white border-0 mr-2"
          >
            {isSaving ? t('common.saving') : t('common.save')}
          </Button>

          <Button
            icon={ArrowPathIcon}
            onClick={handleRefresh}
            className="bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 mr-2"
            title={t('pipeline.refresh')}
            aria-label={t('pipeline.refresh')}
            disabled={iframeLoading}
          >
            {t('pipeline.refresh')}
          </Button>

          <Button
            icon={ArrowLeftIcon}
            onClick={navigateToPipelines}
            className="bg-blue-100 hover:bg-blue-200 border border-blue-300 text-blue-700 mx-1"
            title={t('pipeline.backToPipelines')}
            aria-label={t('pipeline.backToPipelines')}
          >
            {t('pipeline.backToPipelines')}
          </Button>

          <Button
            icon={ArrowsPointingOutIcon}
            onClick={() => setIsFullscreen(true)}
            className={`bg-blue-500 hover:bg-blue-600 text-white border-0 ml-3 ${!iframeUrl ? 'opacity-60 cursor-not-allowed' : ''}`}
            disabled={!iframeUrl}
            title={t('hop.openFullScreen')}
            aria-label={t('hop.openFullScreen')}
          >
            {t('hop.openFullScreen')}
          </Button>
        </div>
      </nav>

      <div className="relative">
        {iframeUrl ? (
          <iframe
            ref={iframeRef}
            src={iframeUrl}
            className="w-full rounded-md shadow-inner border border-gray-100 transition-all duration-200"
            style={{ height: 'calc(100vh - 120px)' }}
            onLoad={() => setIframeLoading(false)}
            title={name}
          />
        ) : (
          <div
            className="flex items-center justify-center w-full bg-gray-50 border-2 border-dashed border-gray-300 rounded-lg"
            style={{ height: 'calc(100vh - 120px)' }}
          >
            <ExclamationCircleIcon className="w-12 h-12 mx-auto text-red-500 mb-3" />
            <div className="flex justify-center gap-2">
              <Button
                icon={ArrowPathIcon}
                onClick={handleRefresh}
                className="bg-blue-500 hover:bg-blue-600 text-white border-0"
                disabled={iframeLoading}
              >
                {t('pipeline.refresh')}
              </Button>
              <Button
                icon={ArrowLeftIcon}
                onClick={navigateToPipelines}
                className="bg-blue-100 hover:bg-blue-200 border border-blue-300 text-blue-700"
              >
                {t('pipeline.backToPipelines')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
