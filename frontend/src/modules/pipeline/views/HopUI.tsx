import { useState, useEffect } from 'react';
import {
  CheckCircle,
  X,
  Maximize,
  Minimize,
  AlertCircle,
  Play,
  Pause,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/router';
import { toast } from 'react-toastify';
import { useGetPipelineQuery, useUpdatePipelineMutation } from '../pipeline';
import { useGetHopAvailabilityQuery } from '../hop';
import { useTranslation } from 'react-i18next';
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
  const [isAnimationPaused, setIsAnimationPaused] = useState<boolean>(false);

  const router = useRouter();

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

  const CinematicBackground = () => (
    <motion.div
      className="absolute inset-0 opacity-20 z-[99999999]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 0.2 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1 }}
    >
      <motion.div
        className={`absolute inset-0 bg-gradient-to-br from-primary via-primary/80 to-primary/60 ${
          isAnimationPaused ? '' : 'animate-pulse'
        }`}
        animate={
          isAnimationPaused
            ? {}
            : {
                background: [
                  'linear-gradient(45deg, var(--color-primary), var(--color-primary-foreground))',
                  'linear-gradient(135deg, var(--color-primary-foreground), var(--color-primary))',
                  'linear-gradient(225deg, var(--color-primary), var(--color-primary-foreground))',
                  'linear-gradient(315deg, var(--color-primary-foreground), var(--color-primary))',
                ],
              }
        }
        transition={{
          duration: 8,
          repeat: Number.POSITIVE_INFINITY,
          ease: 'easeInOut',
        }}
      />
      <motion.div
        className="absolute inset-0 bg-gradient-to-tr from-transparent via-primary/30 to-transparent"
        animate={
          isAnimationPaused
            ? {}
            : {
                rotate: [0, 360],
                scale: [1, 1.1, 1],
              }
        }
        transition={{
          duration: 20,
          repeat: Number.POSITIVE_INFINITY,
          ease: 'linear',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/20" />
    </motion.div>
  );

  const FloatingControls = () => (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      className="absolute bottom-6 left-6 z-20 flex gap-3"
    >
      <motion.div
        className="flex gap-2 bg-black/20 backdrop-blur-md border border-white/10 p-3 rounded-xl shadow-2xl"
        whileHover={{ scale: 1.02 }}
        transition={{ type: 'spring', stiffness: 300 }}
      >
        <motion.button
          onClick={savePipeline}
          disabled={!data}
          className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          <CheckCircle size={16} />
          {t('validate_pipeline')}
        </motion.button>

        <motion.button
          onClick={navigateToPipelines}
          className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg font-medium transition-all duration-200"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          <X size={16} />
          {t('cancel')}
        </motion.button>

        <motion.button
          onClick={toggleFullscreen}
          className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg font-medium transition-all duration-200"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          <Minimize size={16} />
          {t('hop.closeFullScreen')}
        </motion.button>

        <motion.button
          onClick={() => setIsAnimationPaused(!isAnimationPaused)}
          className="flex items-center gap-2 px-3 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg font-medium transition-all duration-200"
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          title={isAnimationPaused ? 'Resume Animation' : 'Pause Animation'}
        >
          {isAnimationPaused ? <Play size={16} /> : <Pause size={16} />}
        </motion.button>
      </motion.div>
    </motion.div>
  );

  const LoadingState = () => (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col items-center justify-center min-h-[60vh] space-y-6"
    >
      {statusCode === 503 ? (
        <>
          <motion.div
            animate={{ rotate: 360 }}
            transition={{
              duration: 2,
              repeat: Number.POSITIVE_INFINITY,
              ease: 'linear',
            }}
            className="relative"
          >
            <div className="w-16 h-16 border-4 border-primary/20 border-t-primary rounded-full" />
          </motion.div>
          <motion.div
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-center space-y-2"
          >
            <p className="text-lg font-medium text-gray-700">
              {t('waitingInQueueMessage')}
            </p>
            <p className="text-sm text-gray-500">
              {'Please wait while we prepare your Hop instance...'}
            </p>
          </motion.div>
        </>
      ) : (
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex items-center gap-3 text-xl text-gray-600"
        >
          <AlertCircle className="text-amber-500" size={24} />
          <span>{t('hop.instanceNotAvailable')}</span>
        </motion.div>
      )}
    </motion.div>
  );

  return (
    <div className={isFullscreen ? 'fixed inset-0 z-50 bg-black' : 'relative'}>
      <AnimatePresence>
        {isFullscreen && <CinematicBackground />}
      </AnimatePresence>

      <AnimatePresence>
        {!isFullscreen && (
          <motion.nav
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className="mb-6 flex justify-between items-center relative z-10"
          >
            <div className="space-y-2">
              <motion.h2
                initial={{ x: -20, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="text-3xl font-bold text-gray-900"
              >
                Pipeline: {data?.name}
              </motion.h2>
              <motion.p
                initial={{ x: -20, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
                className="text-gray-600"
              >
                {data?.description}
              </motion.p>
            </div>

            <motion.div
              initial={{ x: 20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: 0.1 }}
              className="flex gap-3"
            >
              <motion.button
                onClick={navigateToPipelines}
                className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg font-medium transition-all duration-200"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <X size={16} />
                {t('cancel')}
              </motion.button>

              <motion.button
                onClick={savePipeline}
                disabled={!data || !isHopInstanceAvailable}
                className="flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg font-medium transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <CheckCircle size={16} />
                {t('validate_pipeline')}
              </motion.button>

              <motion.button
                onClick={toggleFullscreen}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-all duration-200"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Maximize size={16} />
                {t('hop.openFullScreen')}
              </motion.button>
            </motion.div>
          </motion.nav>
        )}
      </AnimatePresence>

      {hopInstance === null || !isHopInstanceAvailable ? (
        <LoadingState />
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="relative"
        >
          <AnimatePresence>
            {isFullscreen && <FloatingControls />}
          </AnimatePresence>

          <motion.iframe
            src={`/${hopInstance}/ui`}
            className={`w-full border-0 rounded-lg ${isFullscreen ? '' : 'shadow-lg'}`}
            style={{
              height: isFullscreen ? '100vh' : 'calc(100vh - 140px)',
            }}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3 }}
          />
        </motion.div>
      )}
    </div>
  );
};
