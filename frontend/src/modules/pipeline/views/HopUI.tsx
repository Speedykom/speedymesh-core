import { useState, useEffect } from 'react';
import {
  CheckCircleIcon,
  XMarkIcon,
  ArrowsPointingOutIcon,
  ArrowsPointingInIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@tremor/react';
import { useRouter } from 'next/router';
import { toast } from 'react-toastify';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { useGetHopAvailabilityQuery } from '../hop';
import { useTranslation } from 'react-i18next';
import { Loader } from '../../../common/components/Loader';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '../../auth/auth';
import { websocketClient } from '../../../common/websocket/WebSocketClient';

interface HopUIProps {
  name: string;
}

export const HopUI = ({ name }: HopUIProps) => {
  const { t } = useTranslation();
  const { data, refetch: pipelineQueryRefetch } = useGetPipelineQuery(name, {
    refetchOnMountOrArgChange: true,
  });
  const [updatePipeline] = useUpdatePipelineMutation();
  const {
    data: hopData,
    error: hopError,
    refetch: hopRefetch,
  } = useGetHopAvailabilityQuery(undefined, {
    skip: !data,
    refetchOnMountOrArgChange: true,
  });
  const [hopInstance, setHopInstance] = useState<string | null>(null);
  const [isHopInstanceAvailable, setIsHopInstanceAvailable] =
    useState<boolean>(false);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [isWaiting, setIsWaiting] = useState<boolean>(false);
  const userId = useSelector(selectCurrentUserId);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  useEffect(() => {
    let pollInterval: NodeJS.Timeout;

    const checkHopInstance = async () => {
      if (data) {
        if ('instance' in data) hopRefetch();
        setHopInstance(null);
        pipelineQueryRefetch();
      }
    };

    const startPolling = () => {
      checkHopInstance();
      pollInterval = setInterval(() => {
        checkHopInstance();
      }, 5000);
    };

    const applyHopInstance = async () => {
      if (hopData && data && data.instance) {
        try {
          const response = await fetch(`/${data.instance}/ui`);
          if (response.status === 200) {
            setIsHopInstanceAvailable(true);
            setHopInstance(data.instance);
          } else {
            setIsHopInstanceAvailable(false);
          }
        } catch (error) {
          setIsHopInstanceAvailable(false);
        }
      }
    };

    if (data && !isHopInstanceAvailable) {
      startPolling();
    }

    if (hopData) {
      applyHopInstance();
    }

    return () => {
      if (pollInterval) {
        clearInterval(pollInterval);
      }
    };
  }, [data, hopData, isHopInstanceAvailable]);

  useEffect(() => {
    if (hopError) {
      if ('message' in hopError && hopError.message === 'NOT_AVAILABLE') {
        setStatusCode(503);
        setIsHopInstanceAvailable(false);
        setIsWaiting(true);

        if (userId) {
          websocketClient.send({
            type: 'HOP_JOIN_QUEUE',
            payload: { userId },
          });
        }
      }
    }
  }, [hopError, userId]);

  useEffect(() => {
    if (isWaiting && userId) {
      const handleHopAvailable = () => {
        window.location.reload();
      };

      websocketClient.subscribe('HOP_INSTANCE_AVAILABLE', handleHopAvailable);
      return () => {
        websocketClient.unsubscribe(
          'HOP_INSTANCE_AVAILABLE',
          handleHopAvailable
        );
      };
    }
  }, [isWaiting, userId]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isHopInstanceAvailable && userId) {
        websocketClient.send({
          type: 'HOP_USER_LEFT',
          payload: { userId },
        });
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      handleBeforeUnload();
    };
  }, [isHopInstanceAvailable, userId]);

  function toggleFullscreen() {
    setIsFullscreen(!isFullscreen);
  }

  const savePipeline = async () => {
    // Update pipeline should not be possible if data is not valid
    if (!data) {
      return;
    }
    try {
      const response = await updatePipeline({
        name: data?.name ?? 'Pipeline Name',
        created: data?.created ?? 'Creation Time',
        description: data?.description ?? 'Description',
      });
      if ('data' in response && response.data.status === 'success') {
        await navigateToPipelines();
        toast.success('Pipeline updated successfully', {
          position: 'top-right',
        });
        return;
      }
      /* eslint-disable no-console */
      console.error('API failed to update pipeline', response);
      throw new Error('API failed to update pipeline');
    } catch (e) {
      /* eslint-disable no-console */
      console.error('Failed to update pipeline', e);
      await navigateToPipelines();
      toast.error('Unable to update pipeline', { position: 'top-right' });
    }
  };

  const navigateToPipelines = () => {
    return router.push(`/pipelines`);
  };

  const router = useRouter();
  return (
    <div
      className={
        isFullscreen ? 'fixed inset-0 z-[999999999999999] bg-white' : ''
      }
    >
      {!isFullscreen && (
        <nav className="mb-5 flex justify-between items-center">
          <div>
            <h2 className="text-3xl">Pipeline : {data?.name}</h2>
            <p className="my-2 text-gray-600">{data?.description}</p>
          </div>
          <div>
            <Button
              icon={XMarkIcon}
              onClick={navigateToPipelines}
              className="bg-gray-400 hover:bg-gray-400-hover border-0 mx-1"
            >
              {t('cancel')}
            </Button>
            <Button
              icon={CheckCircleIcon}
              disabled={!data || isHopInstanceAvailable === false}
              onClick={savePipeline}
              className="bg-primary border-0 mx-1"
            >
              {t('validate_pipeline')}
            </Button>
            <Button
              icon={ArrowsPointingOutIcon}
              onClick={toggleFullscreen}
              className="bg-blue-500 hover:bg-blue-600 text-white border-0 ml-3"
            >
              {t('hop.openFullScreen')}
            </Button>
          </div>
        </nav>
      )}
      {hopInstance === null || !isHopInstanceAvailable ? (
        <>
          <div className="flex flex-col items-center justify-center">
            {statusCode == 503 ? (
              <>
                <span>{t('waitingInQueueMessage')}</span>
                <div className="w-24 h-24">
                  <Loader />
                </div>
              </>
            ) : (
              <p className="text-xl">
                <span>{t('hop.instanceNotAvailable')}</span>
              </p>
            )}
          </div>
          {/* Showing default hop for test usage only */}
          {/* <iframe src={`/hop/ui`} className="w-full h-screen" /> */}
        </>
      ) : (
        <div className="relative">
          {isFullscreen && (
            <div className="opacity-50 absolute bottom-2 left-2 z-10 flex gap-2 bg-white/90 p-2 rounded-md shadow-md">
              <Button
                icon={CheckCircleIcon}
                disabled={!data}
                onClick={savePipeline}
                className="bg-primary border-0"
              >
                {t('validate_pipeline')}
              </Button>
              <Button
                icon={XMarkIcon}
                onClick={navigateToPipelines}
                className="bg-gray-400 hover:bg-gray-400-hover border-0"
              >
                {t('cancel')}
              </Button>
              <Button
                icon={ArrowsPointingInIcon}
                onClick={toggleFullscreen}
                className="bg-blue-500 hover:bg-blue-600 text-white border-0"
              >
                {t('hop.closeFullScreen')}
              </Button>
            </div>
          )}
          <iframe
            src={`/${hopInstance}/ui`}
            className="w-full"
            style={{ height: isFullscreen ? '100vh' : 'calc(100vh - 120px)' }}
          />
        </div>
      )}
    </div>
  );
};
