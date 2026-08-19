import React from 'react';
import { AlertCircle, RefreshCw, Home } from 'lucide-react';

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
}: ErrorStateProps) => (
  <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
    <div className="w-14 h-14 bg-[#fee2e2] rounded-full flex items-center justify-center">
      <AlertCircle className="w-7 h-7 text-[#ef4444]" />
    </div>
    <div className="max-w-md">
      <h2 className="text-[18px] font-medium text-[#111827] mb-1">{title}</h2>
      {description ? (
        <p className="text-[14px] text-[#6b7280]">{description}</p>
      ) : null}
      {supportCode ? (
        <p className="mt-2 text-[12px] text-[#6b7280]">
          {supportCodeLabel ? `${supportCodeLabel}: ` : null}
          <code>{supportCode}</code>
        </p>
      ) : null}
    </div>
    {detail ? (
      <pre className="max-w-xl overflow-auto rounded-[8px] bg-[#f9fafb] border border-[#e5e7eb] p-3 text-left text-[12px] text-[#6b7280]">
        {detail}
      </pre>
    ) : null}
    {(onRetry || onHome) && (
      <div className="flex gap-3">
        {onRetry ? (
          <button
            onClick={onRetry}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] bg-primary hover:bg-primary-hover text-[14px] text-white transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            {retryLabel}
          </button>
        ) : null}
        {onHome ? (
          <button
            onClick={onHome}
            className="flex items-center gap-2 h-[40px] px-5 rounded-[10px] border border-[#e5e7eb] bg-white text-[14px] text-[#374151] hover:bg-gray-50 transition-colors"
          >
            <Home className="w-4 h-4" />
            {homeLabel}
          </button>
        ) : null}
      </div>
    )}
  </div>
);
