import React from 'react';
import Button from '@/common/components/ui/Button';

export interface EntityCardMetaItem {
  label: string;
  value: React.ReactNode;
}

export interface EntityCardPrimaryAction {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

interface EntityCardProps {
  /** Optional hero region rendered above the title (e.g. thumbnail, chart preview). Grid variant only. */
  hero?: React.ReactNode;
  title: string;
  titleBadges?: React.ReactNode;
  headerAction?: React.ReactNode;
  status?: React.ReactNode;
  metadata: EntityCardMetaItem[];
  children?: React.ReactNode;
  /** Optional content rendered only by the list variant. */
  listContent?: React.ReactNode;
  primaryAction?: EntityCardPrimaryAction;
  secondaryAction?: React.ReactNode;
  onClick?: () => void;
  selectable?: boolean;
  isSelected?: boolean;
  onSelect?: () => void;
  disabled?: boolean;
  className?: string;
  variant?: 'grid' | 'list';
  'data-testid'?: string;
}

export default function EntityCard({
  hero,
  title,
  titleBadges,
  headerAction,
  status,
  metadata,
  children,
  listContent,
  primaryAction,
  secondaryAction,
  onClick,
  selectable,
  isSelected,
  onSelect,
  disabled,
  className = '',
  variant = 'grid',
  'data-testid': dataTestId,
}: EntityCardProps) {
  const hasActions = !!(primaryAction || secondaryAction);
  const isInteractive = !!onClick && !disabled;

  const baseClass = [
    'entity-card group relative bg-white border rounded-[8px] shadow-sm transition-all duration-300',
    isSelected
      ? 'border-primary bg-primary-50 shadow-[0_0_0_4px_rgba(86,160,154,0.15)]'
      : 'border-tremor-border',
    disabled
      ? 'opacity-60 cursor-not-allowed'
      : !isSelected
        ? 'hover:shadow-[0_10px_30px_-8px_rgba(86,160,154,0.35)] hover:border-primary/40'
        : '',
    isInteractive ? 'hover:-translate-y-0.5' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (variant === 'list') {
    return (
      <div
        data-testid={dataTestId}
        className={`${baseClass} flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6 px-4 sm:px-6 py-4 sm:min-h-[72px] ${isInteractive ? 'cursor-pointer' : ''}`}
        onClick={isInteractive ? onClick : undefined}
      >
        {/* Title + status */}
        <div className="flex items-center gap-3 w-full sm:w-[240px] sm:flex-shrink-0 min-w-0">
          <h3
            className="text-[15px] font-semibold text-ink truncate"
            title={title}
          >
            {title}
          </h3>
          {status && <div className="flex-shrink-0">{status}</div>}
        </div>

        {listContent && (
          <div className="w-full min-w-0 sm:w-[200px] sm:flex-shrink-0">
            {listContent}
          </div>
        )}

        {/* Metadata — wraps instead of being clipped once it can't fit
            alongside the title/actions columns. */}
        {metadata.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 sm:flex-1 min-w-0">
            {metadata.map((item, i) => (
              <p
                key={i}
                className="text-[13px] flex items-center gap-1 min-w-0 max-w-full sm:max-w-[220px]"
              >
                <span className="text-tremor-content flex-shrink-0">
                  {item.label}:
                </span>
                <span className="text-ink font-medium truncate min-w-0">
                  {item.value}
                </span>
              </p>
            ))}
          </div>
        )}

        {/* Actions */}
        {hasActions && (
          <div className="flex items-center gap-2 flex-shrink-0 w-full sm:w-auto sm:ml-auto">
            {primaryAction && (
              <Button
                onClick={(e) => {
                  e.stopPropagation();
                  primaryAction.onClick();
                }}
                disabled={disabled}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 h-9 px-4 bg-primary hover:bg-primary-hover text-white text-[13px] font-medium rounded-[6px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {primaryAction.icon}
                {primaryAction.label}
              </Button>
            )}
            {secondaryAction}
          </div>
        )}
      </div>
    );
  }

  const hasBelowTitleContent = !!children || metadata.length > 0;

  return (
    <div data-testid={dataTestId} className={`${baseClass} flex flex-col`}>
      {/* ── Hero (thumbnail, chart preview, etc.) ── */}
      {hero && (
        <div className="relative overflow-hidden rounded-t-[8px]">{hero}</div>
      )}

      {/* ── Body ── */}
      <div
        className={`px-[22px] ${hero ? 'pt-4' : 'pt-[22px]'} flex flex-col gap-4 ${isInteractive ? 'cursor-pointer' : ''}`}
        onClick={isInteractive ? onClick : undefined}
      >
        {/* Title row */}
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <h3
              className="text-[18px] font-bold leading-7 text-ink truncate"
              title={title}
            >
              {title}
            </h3>
            {titleBadges}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 mt-1">
            {status}
            {headerAction}
          </div>
        </div>

        {/* Accent bar — draws from left to right on hover, matches old dashboards/charts feel */}
        {hasBelowTitleContent && (
          <div
            className="h-0.5 rounded-full bg-primary w-8 opacity-40 group-hover:w-16 group-hover:opacity-90 transition-all duration-500 ease-out"
            aria-hidden
          />
        )}

        {/* Extra slot (e.g. validation error box) */}
        {children}

        {/* Metadata — two-column grid: labels align, values align */}
        {metadata.length > 0 && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            {metadata.map((item, i) => (
              <React.Fragment key={i}>
                <dt className="text-[13px] text-tremor-content leading-5 whitespace-nowrap">
                  {item.label}
                </dt>
                <dd className="text-[14px] text-ink font-medium leading-5 min-w-0 truncate">
                  {item.value}
                </dd>
              </React.Fragment>
            ))}
          </dl>
        )}
      </div>

      {/* ── Footer ── */}
      {hasActions && (
        <div className="px-[22px] pb-[22px] pt-4 mt-auto flex items-center gap-3">
          {primaryAction && (
            <Button
              onClick={(e) => {
                e.stopPropagation();
                primaryAction.onClick();
              }}
              disabled={disabled}
              className="flex-1"
            >
              {primaryAction.icon}
              {primaryAction.label}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}

      {/* ── Selection checkbox ── */}
      {selectable && (
        <input
          type="checkbox"
          className="absolute bottom-4 right-4 w-5 h-5 cursor-pointer"
          checked={isSelected}
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.();
          }}
          onChange={() => {}}
          aria-label={`Select ${title}`}
        />
      )}
    </div>
  );
}
