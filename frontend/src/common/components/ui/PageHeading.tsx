import type { ReactNode } from 'react';

interface PageHeadingProps {
  /** Main page title (rendered as an h1). */
  title: ReactNode;
  /** Optional descriptive subtitle shown under the title. */
  subtitle?: ReactNode;
  /** Optional content aligned to the right of the heading (e.g. a button). */
  action?: ReactNode;
  /** Wrapper spacing/util classes. Defaults to `mb-8`; pass to override. */
  className?: string;
}

/**
 * Standardized page section sub-header (title + subtitle) used across all pages
 * so the font, size and spacing stay consistent everywhere. Renders below the
 * global TopBar / grand title.
 */
export default function PageHeading({
  title,
  subtitle,
  action,
  className = 'mb-8',
}: PageHeadingProps) {
  return (
    <div
      className={`flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between ${className}`}
    >
      <div className="space-y-1">
        <h1 className="text-[32px] font-normal leading-[48px] text-tremor-content-strong">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[16px] text-tremor-content leading-6">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  );
}
