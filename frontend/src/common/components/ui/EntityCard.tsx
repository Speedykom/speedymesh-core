import React from 'react';

export interface EntityCardStatus {
  label: string;
  className?: string;
  style?: React.CSSProperties;
}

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
  status?: EntityCardStatus;
  metadata: EntityCardMetaItem[];
  children?: React.ReactNode;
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
      : 'border-[#e5e7eb]',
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
        className={`${baseClass} flex flex-col sm:flex-row sm:items-center px-4 sm:px-6 py-4 gap-3 sm:gap-6 sm:min-h-[72px] ${isInteractive ? 'cursor-pointer' : ''}`}
        onClick={isInteractive ? onClick : undefined}
      >
        {/* Title + status */}
        <div className="flex items-center gap-3 w-full sm:w-[240px] sm:flex-shrink-0 min-w-0">
          <h3
            className="text-[15px] font-semibold text-[#0b0b0b] truncate"
            title={title}
          >
            {title}
          </h3>
          {status && (
            <span
              className={`text-[11px] font-semibold rounded-full px-2.5 py-0.5 whitespace-nowrap capitalize flex-shrink-0 ${status.className ?? ''}`}
              style={status.style}
            >
              {status.label}
            </span>
          )}
        </div>

        {/* Metadata inline */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 flex-1 min-w-0">
          {metadata.map((item, i) => (
            <p key={i} className="text-[13px] whitespace-nowrap">
              <span className="text-[#6b7280]">{item.label}:</span>{' '}
              <span className="text-[#0b0b0b] font-medium">{item.value}</span>
            </p>
          ))}
        </div>

        {/* Actions */}
        {hasActions && (
          <div className="flex items-center gap-3 flex-shrink-0 w-full sm:w-auto sm:ml-auto">
            {primaryAction && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  primaryAction.onClick();
                }}
                disabled={disabled}
                className="flex items-center gap-2 h-9 px-5 bg-primary hover:bg-primary-hover text-white text-[13px] font-medium rounded-[6px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {primaryAction.icon}
                {primaryAction.label}
              </button>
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
              className="text-[18px] font-bold leading-7 text-[#0b0b0b] truncate"
              title={title}
            >
              {title}
            </h3>
            {titleBadges}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0 mt-1">
            {status && (
              <span
                className={`text-[12px] font-semibold rounded-full px-3 py-1 whitespace-nowrap capitalize ${status.className ?? ''}`}
                style={status.style}
              >
                {status.label}
              </span>
            )}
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
                <dt className="text-[13px] text-[#6b7280] leading-5 whitespace-nowrap">
                  {item.label}
                </dt>
                <dd className="text-[14px] text-[#0b0b0b] font-medium leading-5 min-w-0 truncate">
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
            <button
              onClick={(e) => {
                e.stopPropagation();
                primaryAction.onClick();
              }}
              disabled={disabled}
              className="flex-1 flex items-center justify-center gap-2 h-9 px-4 bg-primary hover:bg-primary-hover text-white text-[14px] font-medium rounded-[6px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {primaryAction.icon}
              {primaryAction.label}
            </button>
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
