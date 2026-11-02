import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CloudOff, Lock, RotateCw } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Button from '@/common/components/ui/Button';
import {
  classifyReviewError,
  reasonKeyFor,
  type ReviewError,
} from './review-errors';

// What became of a decision the reviewer sent:
//   recorded  the backend recorded it
//   stale     the row moved on (404, 409, or a 400 with no field to fix):
//             the queues are refetched and the open modal should close
//   refused   anything else: the reviewer stays where they are and the open
//             modal shows why, with a retry for a network or server failure
export type DecisionOutcome =
  | { status: 'recorded' }
  | { status: 'stale'; error: ReviewError }
  | { status: 'refused'; error: ReviewError };

// Runs one decide call at a time. Nothing is applied before the backend
// answers: a screen only shows a decision as made once `recorded` comes back.
export function useReviewDecision<Request>(
  send: (request: Request) => Promise<unknown>
) {
  const [error, setError] = useState<ReviewError | null>(null);
  const [lastRequest, setLastRequest] = useState<Request | null>(null);
  const [isSending, setIsSending] = useState(false);

  const submit = async (request: Request): Promise<DecisionOutcome> => {
    setError(null);
    setLastRequest(request);
    setIsSending(true);
    try {
      await send(request);
      return { status: 'recorded' };
    } catch (err) {
      const classified = classifyReviewError(err);
      if (classified.kind === 'gone' || classified.kind === 'conflict') {
        return { status: 'stale', error: classified };
      }
      setError(classified);
      return { status: 'refused', error: classified };
    } finally {
      setIsSending(false);
    }
  };

  const reset = () => {
    setError(null);
    setLastRequest(null);
  };

  return { submit, error, lastRequest, isSending, reset };
}

// A backend sentence in the reader's language: its translation when the
// backend sent a known one, otherwise the screen's own fallback. The raw
// English is never shown, since the backend has no other language.
export function useBackendReason() {
  const { t } = useTranslation();
  return (message: string | undefined, fallbackKey: string) =>
    t(reasonKeyFor(message) ?? fallbackKey);
}

// Reloads the queue and says whether the publication is still in it: true,
// false, or undefined when the queue couldn't be reloaded (the connection is
// still down, say). A retry uses it so a decision the server already
// recorded before failing (a 5xx) is never sent a second time.
export async function isStillQueued(
  reload: () => PromiseLike<{
    data?: readonly { id: number }[];
    isError?: boolean;
  }>,
  id: number
): Promise<boolean | undefined> {
  try {
    const { data, isError } = await reload();
    if (isError || !data) return undefined;
    return data.some((row) => row.id === id);
  } catch {
    return undefined;
  }
}

// The notice shown once a stale row has closed the modal.
export function useStaleNotice() {
  const { t } = useTranslation();
  const reason = useBackendReason();
  return (error: ReviewError) =>
    error.kind === 'gone'
      ? {
          title: t('dataspace.review.errors.goneTitle'),
          message: t('dataspace.review.errors.goneMessage'),
        }
      : {
          title: t('dataspace.review.errors.conflictTitle'),
          message: reason(
            error.serverMessage,
            'dataspace.review.errors.conflictFallback'
          ),
        };
}

interface QueueLoadErrorProps {
  // The failed query's error, to tell a refusal from a lost connection.
  error: unknown;
  onRetry: () => void;
  isRetrying: boolean;
}

// A queue that failed to load. Never shown as "nothing waiting": an empty
// list and an unknown list are different answers. A refusal is not a
// connection problem, so it says so, with the backend's reason translated.
export function QueueLoadError({
  error,
  onRetry,
  isRetrying,
}: QueueLoadErrorProps) {
  const { t } = useTranslation();
  const reason = useBackendReason();
  const classified = classifyReviewError(error);
  // A list answers a bad filter with a field error, not an "error" sentence.
  const serverMessage =
    classified.serverMessage ?? Object.values(classified.fieldErrors)[0];

  let icon = AlertTriangle;
  let title = t('dataspace.review.loadError.title');
  let description = reason(
    serverMessage,
    'dataspace.review.loadError.description'
  );
  if (classified.kind === 'forbidden') {
    icon = Lock;
    title = t('dataspace.review.loadError.forbiddenTitle');
    description = reason(
      serverMessage,
      'dataspace.review.loadError.forbiddenDescription'
    );
  } else if (classified.kind === 'network') {
    icon = CloudOff;
    description = t('dataspace.review.loadError.networkDescription');
  }

  return (
    <EmptyState icon={icon} title={title} description={description}>
      <Button
        variant="neutral"
        icon={RotateCw}
        loading={isRetrying}
        onClick={onRetry}
      >
        {t('dataspace.review.errors.retry')}
      </Button>
    </EmptyState>
  );
}
