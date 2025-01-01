import { CheckCircleIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { Button } from '@tremor/react';
import { useRouter } from 'next/router';
import { toast } from 'react-toastify';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import axios from 'axios';
import secureLocalStorage from 'react-secure-storage';

interface HopUIProps {
  name: string;
}

export const HopUI = ({ name }: HopUIProps) => {
  const { t } = useTranslation();
  const { data } = useGetPipelineQuery(name, {
    refetchOnMountOrArgChange: true,
  });
  const [updatePipeline] = useUpdatePipelineMutation();
  const [hopInstance, setHopInstance] = useState<string | null>(null);

  useEffect(() => {
    const checkHopAvailability = async () => {
      try {
        const tokens = secureLocalStorage.getItem('tokens') as {
          accessToken: string;
        };
        const token = tokens?.accessToken;
        const response: any = await axios.get(
          `${process.env.NEXT_PUBLIC_BASE_URL}/api/hop/`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          }
        );
        if (response.status === 200) {
          setHopInstance(response.data.instance);
        } else if (response.status === 403) {
          setHopInstance(null);
        }
      } catch (error) {
        setHopInstance(null);
      }
    };

    checkHopAvailability();
  }, []);

  const savePipeline = async () => {
    try {
      const response = await updatePipeline(name);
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
            {t('save')}
          </Button>
        </div>
      </nav>
      {hopInstance === null ? (
        <>
          <p>Hop not available</p>
          {/* Showing default hop for test usage only */}
          <p>Showing default hop</p>
          <iframe src={`/hop/ui`} className="w-full h-screen" />
        </>
      ) : (
        <div>
          <iframe src={`/${hopInstance}/ui`} className="w-full h-screen" />
        </div>
      )}
    </div>
  );
};
