import { useTranslation } from 'react-i18next';
import { AlertTriangle, RotateCw } from 'lucide-react';
import NotificationBanner from '@/common/components/ui/NotificationBanner';
import Button from '@/common/components/ui/Button';
import type { ReviewError } from '../review-errors';
import { useBackendReason } from '../review-decision';

interface ReviewDecisionErrorProps {
  error: ReviewError;
  // Field errors the surrounding form already shows next to the field.
  inlineFields?: readonly string[];
  onRetry?: () => void;
  isRetrying?: boolean;
}

// Why a decision wasn't recorded, shown inside the open decision modal. A
// stale row (404/409) closes the modal instead, so it isn't handled here.
export function ReviewDecisionError({
  error,
  inlineFields = [],
  onRetry,
  isRetrying,
}: ReviewDecisionErrorProps) {
  const { t } = useTranslation();
  const reason = useBackendReason();

  if (error.kind === 'fields') {
    const messages = Object.entries(error.fieldErrors)
      .filter(([field]) => !inlineFields.includes(field))
      .map(([, message]) =>
        reason(message, 'dataspace.review.errors.fieldsFallback')
      );
    if (messages.length === 0) return null;
    return (
      <NotificationBanner
        variant="danger"
        icon={AlertTriangle}
        title={t('dataspace.review.errors.fieldsTitle')}
        description={Array.from(new Set(messages)).join(' ')}
      />
    );
  }

  if (error.kind === 'forbidden') {
    return (
      <NotificationBanner
        variant="danger"
        icon={AlertTriangle}
        title={t('dataspace.review.errors.forbiddenTitle')}
        description={reason(
          error.serverMessage,
          'dataspace.review.errors.forbiddenDescription'
        )}
      />
    );
  }

  // Both offer Retry. A lost connection never reached the server; a 5xx did
  // and may have recorded the decision, so it says so, and the screen's
  // retry reloads the queue before sending again.
  if (error.kind === 'network' || error.kind === 'server') {
    const isServer = error.kind === 'server';
    return (
      <div className="space-y-2">
        <NotificationBanner
          variant="danger"
          icon={AlertTriangle}
          title={
            isServer
              ? t('dataspace.review.errors.serverTitle')
              : t('dataspace.review.errors.networkTitle')
          }
          description={
            isServer
              ? t('dataspace.review.errors.serverDescription')
              : t('dataspace.review.errors.networkDescription')
          }
        />
        {onRetry && (
          <div className="flex justify-end">
            <Button
              variant="neutral"
              size="sm"
              icon={RotateCw}
              loading={isRetrying}
              onClick={onRetry}
            >
              {t('dataspace.review.errors.retry')}
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <NotificationBanner
      variant="danger"
      icon={AlertTriangle}
      title={t('dataspace.review.errors.unknownTitle')}
      description={reason(
        error.serverMessage,
        'dataspace.review.errors.unknownDescription'
      )}
    />
  );
}
