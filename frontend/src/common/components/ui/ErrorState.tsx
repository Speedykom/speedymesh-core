import React from 'react';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';
import Button from '@/common/components/ui/Button';

interface ErrorStateProps {
  title: string;
  description?: string;
  supportCode?: string;
  supportCodeLabel?: string;
  /** optional technical detail — only shown when provided (e.g. dev mode) */
  detail?: string;
  onRetry?: () => void;
  retryLabel?: string;
  onHome?: () => void;
  homeLabel?: string;
  /** gently pulse the glyph so the screen looks like it is still working */
  pulsing?: boolean;
  /** swap the error glyph for a spinning reconnect one */
  reconnecting?: boolean;
}

/**
 * Shared, presentational error UI. Used by the global ErrorBoundary fallback
 * and by query-error cases so error UX stays consistent across the app.
 */
export const ErrorState = ({
  title,
  description,
  supportCode,
  supportCodeLabel,
  detail,
  onRetry,
  retryLabel,
  onHome,
  homeLabel,
  pulsing = false,
  reconnecting = false,
}: ErrorStateProps) => {
  const Icon = reconnecting ? RefreshCw : AlertCircle;
  const iconClassName = [
    'w-7 h-7 text-red-500',
    reconnecting ? 'animate-spin' : '',
    pulsing ? 'animate-pulse' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="w-14 h-14 bg-red-100 rounded-full flex items-center justify-center">
        <Icon className={iconClassName} />
      </div>
      <div className="max-w-md">
        <h2 className="text-[18px] font-medium text-tremor-content-strong mb-1">
          {title}
        </h2>
        {description ? (
          <p className="text-[14px] text-tremor-content">{description}</p>
        ) : null}
        {supportCode ? (
          <p className="mt-2 text-[12px] text-tremor-content">
            {supportCodeLabel ? `${supportCodeLabel}: ` : null}
            <code>{supportCode}</code>
          </p>
        ) : null}
      </div>
      {detail ? (
        <pre className="max-w-xl overflow-auto rounded-[8px] bg-tremor-background-muted border border-tremor-border p-3 text-left text-[12px] text-tremor-content">
          {detail}
        </pre>
      ) : null}
      {(onRetry || onHome) && (
        <div className="flex gap-3">
          {onRetry ? (
            <Button
              variant="primary"
              size="lg"
              icon={RefreshCw}
              onClick={onRetry}
            >
              {retryLabel}
            </Button>
          ) : null}
          {onHome ? (
            <Button variant="neutral" size="lg" icon={Home} onClick={onHome}>
              {homeLabel}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
};
