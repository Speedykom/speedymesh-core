import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import { useSelector } from 'react-redux';
import { ErrorState } from './ui/ErrorState';
import { selectIsServerUnavailable } from '@/common/redux/connectivitySlice';

const RECONNECT_LINGER_MS = 900;

export const ServerUnavailableOverlay = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const isServerUnavailable = useSelector(selectIsServerUnavailable);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const wasUnavailable = useRef(false);

  useEffect(() => {
    if (isServerUnavailable) {
      wasUnavailable.current = true;
      setIsReconnecting(false);
      return;
    }

    if (!wasUnavailable.current) {
      return;
    }

    setIsReconnecting(true);
    const timer = setTimeout(() => {
      setIsReconnecting(false);
      wasUnavailable.current = false;
    }, RECONNECT_LINGER_MS);

    return () => clearTimeout(timer);
  }, [isServerUnavailable]);

  if (!isServerUnavailable && !isReconnecting) {
    return null;
  }

  const handleRetry = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleGoBack = () => {
    router.back();
  };

  return (
    <div
      data-testid="server-unavailable-overlay"
      data-state={isReconnecting ? 'reconnecting' : 'unavailable'}
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-tremor-background-muted"
    >
      <ErrorState
        reconnecting={isReconnecting}
        pulsing={!isReconnecting}
        title={
          isReconnecting
            ? t('serverUnavailable.reconnectingTitle')
            : t('serverUnavailable.title')
        }
        description={
          isReconnecting
            ? t('serverUnavailable.reconnectingDescription')
            : t('serverUnavailable.description')
        }
        onRetry={isReconnecting ? undefined : handleRetry}
        retryLabel={t('serverUnavailable.retry')}
        onHome={isReconnecting ? undefined : handleGoBack}
        homeLabel={t('serverUnavailable.back')}
      />
    </div>
  );
};
