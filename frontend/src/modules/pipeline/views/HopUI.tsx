import { useState, useEffect } from 'react';
import { CheckCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Button } from '@tremor/react';
import { useRouter } from 'next/router';
import { toast } from 'react-toastify';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { useGetHopAvailabilityQuery } from '../hop';
import { useTranslation } from 'react-i18next';
import { Loader } from '../../../common/components/Loader';
import { useSelector } from 'react-redux';
import { selectCurrentUserId } from '../../auth/auth';

interface HopUIProps {
  name: string;
}

export const HopUI = ({ name }: HopUIProps) => {
  const { t } = useTranslation();
  const { data } = useGetPipelineQuery(name, {
    refetchOnMountOrArgChange: true,
  });
  const [updatePipeline] = useUpdatePipelineMutation();
  const { data: hopData, error: hopError } = useGetHopAvailabilityQuery(
    undefined,
    {
      skip: !data,
    }
  );
  const [hopInstance, setHopInstance] = useState<string | null>(null);
  const [isHopInstanceAvailable, setIsHopInstanceAvailable] =
    useState<boolean>(false);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [isWaiting, setIsWaiting] = useState<boolean>(false);
  const userId = useSelector(selectCurrentUserId);

  useEffect(() => {
    const checkHopInstance = async () => {
      if (hopData) {
        try {
          let response;
          do {
            response = await fetch(`/${hopData.instance}/ui`);
            if (response.status == 200) {
              setIsHopInstanceAvailable(true);
              setHopInstance(hopData.instance);
              break;
            } else {
              setIsHopInstanceAvailable(false);
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
          } while (response.status != 200);
        } catch (error) {
          setIsHopInstanceAvailable(false);
        }
      } else {
        setHopInstance(null);
      }
    };

    if (data) {
      checkHopInstance();
    }
  }, [data, hopData]);

  useEffect(() => {
    const checkError = async () => {
      if (hopError) {
        if (
          hopError &&
          'message' in hopError &&
          hopError.message == 'NOT_AVAILABLE'
        ) {
          setStatusCode(503);
          setIsHopInstanceAvailable(false);
          setIsWaiting(true);
        }
      }
    };

    checkError();
  }, [hopError]);

  useEffect(() => {
    if (isWaiting) {
      const ws = new WebSocket(
        `${process.env.NEXT_PUBLIC_BASE_URL}/ws/hop/queue/${userId}/`
      );

      ws.onmessage = (event) => {
        const ws_data = JSON.parse(event.data);
        if (ws_data.message === 'AVAILABLE') {
          window.location.reload();
          ws.close();
        }
      };
    }
  }, [isWaiting, userId]);

  useEffect(() => {
    if (isHopInstanceAvailable) {
      const instance_ws = new WebSocket(
        `${process.env.NEXT_PUBLIC_BASE_URL}/ws/hop/instance/${userId}/`
      );

      instance_ws.onclose = () => {
        instance_ws.send(JSON.stringify({ message: 'USER_LEFT', userId }));
        instance_ws.close();
      };
    }
  }, [isHopInstanceAvailable]);

  useEffect(() => {
    window.addEventListener('beforeunload', () => t('leavingHopInstanceAlert'));

    return () => {
      window.removeEventListener('beforeunload', () =>
        t('leavingHopInstanceAlert')
      );
    };
  }, [t, userId]);

  useEffect(() => {
    const handleUnload = () => {
      if (isHopInstanceAvailable) {
        const instance_ws = new WebSocket(
          `${process.env.NEXT_PUBLIC_BASE_URL}/ws/hop/instance/${userId}/`
        );
        instance_ws.send(JSON.stringify({ message: 'USER_LEFT', userId }));
        instance_ws.close();
      }
    };

    window.addEventListener('onunload', handleUnload);

    return () => {
      window.removeEventListener('onunload', handleUnload);
    };
  }, [isHopInstanceAvailable, userId]);

  const savePipeline = async () => {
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
    <div className="">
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
            onClick={savePipeline}
            className="bg-primary border-0 mx-1"
          >
            {t('validate_pipeline')}
          </Button>
        </div>
      </nav>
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
        <div>
          <iframe src={`/${hopInstance}/ui`} className="w-full h-screen" />
        </div>
      )}
    </div>
  );
};
