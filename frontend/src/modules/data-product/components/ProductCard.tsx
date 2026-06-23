import { Eye, Database, Check, MousePointerClick, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';

interface ProductCardProps {
  title: string;
  owner: string;
  noConsumer: string;
  update: string;
  team: string;
  tags?: string[];
  productId: string;
  selectable?: boolean;
  isSelected?: boolean;
  onSelect?: (productId: string) => void;
  disabled?: boolean;
  dagStatus?: string;
  edit?: () => void;
  isLightweight?: boolean;
}

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  success: { bg: 'bg-[#dcfce7]', text: 'text-[#166534]' },
  running: { bg: 'bg-[#fef9c2]', text: 'text-[#854d0e]' },
  queued:  { bg: 'bg-[#fef9c2]', text: 'text-[#854d0e]' },
  pending: { bg: 'bg-[#f3f4f6]', text: 'text-[#6b7280]' },
  failed:  { bg: 'bg-[#fee2e2]', text: 'text-[#991b1b]' },
  error:   { bg: 'bg-[#fee2e2]', text: 'text-[#991b1b]' },
  unknown: { bg: 'bg-[#f3f4f6]', text: 'text-[#6b7280]' },
};

export default function ProductCard({
  title,
  owner,
  noConsumer,
  update,
  team,
  tags = [],
  productId,
  selectable = false,
  isSelected = false,
  onSelect,
  disabled = false,
  dagStatus,
  edit,
  isLightweight = false,
}: ProductCardProps) {
  const { t } = useTranslation();

  const normalized = (dagStatus || '').toLowerCase();
  const statusStyle = STATUS_STYLES[normalized];
  const statusLabel = dagStatus
    ? t(`dataProduct.status.${normalized}`, { defaultValue: dagStatus })
    : null;

  const handleCardClick = () => {
    if (selectable && onSelect) onSelect(productId);
  };

  return (
    <div
      className={`pipeline-card rounded-[8px] flex flex-col relative transition-all duration-150
        ${isSelected
          ? 'bg-[#f8fffe] border-2 border-[#56a09a] shadow-[0_0_0_4px_rgba(86,160,154,0.22)]'
          : 'bg-white border border-[#EBE6E8]'}
        ${disabled ? 'opacity-60' : ''}
        ${selectable ? 'cursor-pointer' : ''}
      `}
      onClick={selectable ? handleCardClick : undefined}
      data-testid="dp-card"
    >
      {/* ── Content area ── */}
      <div className="px-[25px] pt-[25px]">
        {/* Type badge */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f0fdfb] border border-[#ccede9] text-[#56a09a] mb-3">
          <Database className="w-3 h-3" />
          <span className="text-[11px] font-semibold">
            {isLightweight
              ? t('dataProduct.list.lightweightBadge', { defaultValue: 'Lightweight' })
              : t('dataProduct.list.typeBadge', { defaultValue: 'Data Product' })}
          </span>
        </div>

        {/* Title + status badge */}
        <div className={`flex items-start gap-3 ${selectable ? 'pr-5' : ''}`}>
          <h3
            className="text-[18px] font-bold leading-7 text-[#0B0B0B] min-h-[56px] flex-1"
            title={disabled ? undefined : title}
          >
            {disabled ? '···' : title}
          </h3>
          {!disabled && statusLabel && statusStyle && (
            <span
              className={`text-[12px] font-semibold rounded-full px-3 py-1 whitespace-nowrap flex-shrink-0 mt-1 ${statusStyle.bg} ${statusStyle.text}`}
            >
              {statusLabel}
            </span>
          )}
        </div>

        {/* Metadata rows */}
        <div className="mt-4 space-y-4">
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('contractCard.owner', { defaultValue: 'Owner' })}:
            </span>{' '}
            <span className="text-[#717171]">{disabled ? '···' : owner}</span>
          </p>
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('dataProduct.list.consumers')}
            </span>{' '}
            <span className="text-[#717171]">{disabled ? '···' : noConsumer}</span>
          </p>
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('dataProduct.list.lastUpdate')}
            </span>{' '}
            <span className="text-[#717171]">{disabled ? '···' : update}</span>
          </p>
          <p className="text-[14px] leading-5">
            <span className="font-bold text-[#0B0B0B]">
              {t('dataProduct.list.team')}
            </span>{' '}
            <span className="text-[#717171]">{disabled ? '···' : team}</span>
          </p>

          {/* Tags */}
          {tags.length > 0 && !disabled && (
            <div className="flex flex-wrap gap-1 pt-1">
              {tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] text-[#56a09a] bg-[rgba(86,160,154,0.1)] px-2 py-0.5 rounded-full"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="px-[25px] pb-[25px] pt-4 mt-auto flex items-center gap-2">
        {selectable ? (
          <div
            className={`flex-1 h-10 rounded-[6px] flex items-center justify-center gap-2 text-[13px] font-semibold border-2 transition-all duration-150
              ${isSelected
                ? 'bg-[#56a09a] text-white border-[#56a09a]'
                : 'bg-[#eff6f5] text-[#56a09a] border-[#56a09a] hover:bg-[#dff4f2]'
              }`}
          >
            {isSelected ? (
              <>
                <Check className="w-4 h-4" strokeWidth={2.5} />
                {t('dataProduct.list.selectedLabel', { defaultValue: 'Selected' })}
              </>
            ) : (
              <>
                <MousePointerClick className="w-4 h-4" />
                {t('dataProduct.list.clickToSelect', { defaultValue: 'Click to select' })}
              </>
            )}
          </div>
        ) : !disabled ? (
          <Link
            href={`/data-products/${productId}`}
            className="flex-1 flex items-center justify-center gap-2 h-9 bg-[#56A09A] hover:bg-[#4a908a] text-white text-[14px] font-medium rounded-[6px] transition-colors"
          >
            <Eye className="w-4 h-4" />
            {t('dataProduct.list.viewDataProduct')}
          </Link>
        ) : (
          <div className="flex-1 h-9 rounded-[6px] bg-gray-100" />
        )}

        {edit && !disabled && !selectable && (
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              edit();
            }}
            className="h-9 w-9 flex-shrink-0 flex items-center justify-center rounded-[6px] text-[#9ca3af] hover:text-[#56a09a] hover:bg-[#eff6f5] transition-colors"
            aria-label="Edit data product"
          >
            <Pencil className="w-[15px] h-[15px]" strokeWidth={1.8} />
          </button>
        )}
      </div>
    </div>
  );
}
