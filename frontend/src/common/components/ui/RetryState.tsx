import { RotateCw } from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Button from '@/common/components/ui/Button';

/**
 * Something that should have loaded did not, and trying again can fix it: a
 * title and a sentence say what, and one button tries again. Not for a page
 * that does not exist (that is NotFound): a button that leads back to the page
 * that failed would only come here again.
 */
export function RetryState({
  title,
  description,
  retryLabel,
  onRetry,
  isRetrying = false,
}: {
  title: string;
  description?: string;
  retryLabel: string;
  onRetry: () => void;
  isRetrying?: boolean;
}) {
  return (
    <div className="w-full min-h-[60vh] flex items-center justify-center px-6 py-16">
      <EmptyState
        title={title}
        description={description}
        icon={RotateCw}
        variant="flat"
      >
        <Button
          variant="primary"
          icon={RotateCw}
          loading={isRetrying}
          onClick={onRetry}
        >
          {retryLabel}
        </Button>
      </EmptyState>
    </div>
  );
}
