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
  typeBadge?: { icon: React.ReactNode; label: string };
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
}

export default function EntityCard({
  typeBadge,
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
}: EntityCardProps) {
  const hasActions = !!(primaryAction || secondaryAction);

  const baseClass = `entity-card bg-white border rounded-[8px]
    ${isSelected ? 'border-blue-500 bg-blue-50' : 'border-[#ebe6e8]'}
    ${disabled ? 'opacity-60 cursor-not-allowed' : ''}
    ${className}`;

  if (variant === 'list') {
    return (
      <div className={`${baseClass} flex flex-row items-center px-[22px] py-4 gap-6 min-h-[68px]`}>
        {/* Title + status */}
        <div className="flex items-center gap-3 w-[220px] flex-shrink-0 min-w-0">
          <h3
            className="text-[15px] font-bold text-[#0b0b0b] truncate"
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
        <div className="flex items-center gap-6 flex-1 min-w-0 overflow-hidden">
          {metadata.map((item, i) => (
            <p key={i} className="text-[13px] whitespace-nowrap flex-shrink-0">
              <span className="font-bold text-[#0b0b0b]">{item.label}:</span>{' '}
              <span className="text-[#717171]">{item.value}</span>
            </p>
          ))}
        </div>

        {/* Actions */}
        {hasActions && (
          <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
            {primaryAction && (
              <button
                onClick={primaryAction.onClick}
                disabled={disabled}
                className="flex items-center gap-2 h-8 px-4 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[13px] font-medium rounded-[6px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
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

  return (
    <div className={`${baseClass} flex flex-col`}>
      {/* ── Body ── */}
      <div
        className={`px-[22px] pt-[22px] flex flex-col gap-3 ${onClick && !disabled ? 'cursor-pointer' : ''}`}
        onClick={!disabled ? onClick : undefined}
      >
        {/* Type badge */}
        {typeBadge && (
          <div className="inline-flex items-center gap-1.5 self-start px-2.5 py-1 rounded-full bg-[#f0fdfb] border border-[#ccede9] text-[#56a09a]">
            <span className="w-3 h-3 flex items-center justify-center">
              {typeBadge.icon}
            </span>
            <span className="text-[11px] font-semibold">{typeBadge.label}</span>
          </div>
        )}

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

        {/* Extra slot (e.g. validation error box) */}
        {children}

        {/* Metadata */}
        {metadata.length > 0 && (
          <div className="space-y-2">
            {metadata.map((item, i) => (
              <p key={i} className="text-[14px] leading-5">
                <span className="font-bold text-[#0b0b0b]">{item.label}:</span>{' '}
                <span className="text-[#717171]">{item.value}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      {/* ── Footer ── */}
      {hasActions && (
        <div className="px-[22px] pb-[22px] pt-4 mt-auto flex items-center gap-2">
          {primaryAction && (
            <button
              onClick={primaryAction.onClick}
              disabled={disabled}
              className="flex-1 flex items-center justify-center gap-2 h-9 bg-[#56a09a] hover:bg-[#4a908a] text-white text-[14px] font-medium rounded-[6px] transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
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
