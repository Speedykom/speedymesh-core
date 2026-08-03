import React from 'react';
import { Eye, Trash2, Check, MousePointerClick, Database } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import EntityCard from '@/common/components/ui/EntityCard';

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
  onDelete?: () => void;
  variant?: 'grid' | 'list';
}

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  success: { bg: 'bg-[#dcfce7]', text: 'text-[#166534]' },
  running: { bg: 'bg-[#fef9c2]', text: 'text-[#854d0e]' },
  queued: { bg: 'bg-[#fef9c2]', text: 'text-[#854d0e]' },
  pending: { bg: 'bg-[#f3f4f6]', text: 'text-[#6b7280]' },
  failed: { bg: 'bg-[#fee2e2]', text: 'text-[#991b1b]' },
  error: { bg: 'bg-[#fee2e2]', text: 'text-[#991b1b]' },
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
  onDelete,
  variant = 'grid',
}: ProductCardProps) {
  const { t } = useTranslation();
  const router = useRouter();

  const normalized = (dagStatus || '').toLowerCase();
  const statusStyle = STATUS_STYLES[normalized];
  const statusLabel = dagStatus
    ? t(`dataProduct.status.${normalized}`, { defaultValue: dagStatus })
    : undefined;

  const gridMetadata = [
    {
      label: t('contractCard.owner', { defaultValue: 'Owner' }),
      value: disabled ? '···' : owner,
    },
    {
      label: t('dataProduct.list.consumers'),
      value: disabled ? '···' : noConsumer,
    },
    {
      label: t('dataProduct.list.lastUpdate'),
      value: disabled ? '···' : update,
    },
    {
      label: t('dataProduct.list.team'),
      value: disabled ? '···' : team,
    },
    ...(tags.length > 0 && !disabled
      ? [
          {
            label: t('dataProduct.tags', { defaultValue: 'Tags' }),
            value: (
              <span className="flex flex-wrap gap-1">
                {tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="text-[11px] text-[#56a09a] bg-[rgba(86,160,154,0.1)] px-2 py-0.5 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
              </span>
            ),
          },
        ]
      : []),
  ];

  const listMetadata = [
    {
      label: t('contractCard.owner', { defaultValue: 'Owner' }),
      value: disabled ? '···' : owner,
    },
    {
      label: t('dataProduct.list.team'),
      value: disabled ? '···' : team,
    },
    {
      label: t('dataProduct.list.lastUpdate'),
      value: disabled ? '···' : update,
    },
  ];

  const metadata = variant === 'list' ? listMetadata : gridMetadata;

  let primaryAction:
    | { label: string; icon: React.ReactNode; onClick: () => void }
    | undefined;
  let secondaryAction: React.ReactNode;

  if (selectable) {
    secondaryAction = (
      <button
        data-testid="dp-select-btn"
        className={`flex-1 h-10 rounded-[6px] flex items-center justify-center gap-2 text-[13px] font-semibold border-2 transition-all duration-150 ${
          isSelected
            ? 'bg-[#56a09a] text-white border-[#56a09a]'
            : 'bg-[#eff6f5] text-[#56a09a] border-[#56a09a] hover:bg-[#dff4f2]'
        }`}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(productId);
        }}
      >
        {isSelected ? (
          <>
            <Check className="w-4 h-4" strokeWidth={2.5} />
            {t('dataProduct.list.selectedLabel', { defaultValue: 'Selected' })}
          </>
        ) : (
          <>
            <MousePointerClick className="w-4 h-4" />
            {t('dataProduct.list.clickToSelect', {
              defaultValue: 'Click to select',
            })}
          </>
        )}
      </button>
    );
  } else if (!disabled) {
    primaryAction = {
      label: t('dataProduct.list.viewDataProduct'),
      icon: <Eye className="w-4 h-4" />,
      onClick: () => router.push(`/data-products/${productId}`),
    };
    if (onDelete) {
      secondaryAction = (
        <button
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDelete();
          }}
          className="h-9 w-9 flex-shrink-0 flex items-center justify-center border border-[#EBE6E8] rounded-[6px] text-[#717171] hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-colors"
          aria-label="Delete data product"
        >
          <Trash2 className="w-[15px] h-[15px]" />
        </button>
      );
    }
  } else {
    secondaryAction = (
      <div className="flex-1 h-9 rounded-[6px] bg-gray-100" />
    );
  }

  return (
    <div data-testid="dp-card">
      <EntityCard
        variant={variant}
        typeBadge={{
          icon: <Database className="w-3.5 h-3.5" />,
          label: t('dataProduct.typeBadge', { defaultValue: 'Data Product' }),
        }}
        title={disabled ? '···' : title}
        status={
          statusLabel && statusStyle
            ? {
                label: statusLabel,
                className: `${statusStyle.bg} ${statusStyle.text}`,
              }
            : undefined
        }
        metadata={metadata}
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
        disabled={disabled}
        isSelected={selectable ? isSelected : undefined}
        className={
          selectable && isSelected
            ? '!border-[#56a09a] shadow-[0_0_0_4px_rgba(86,160,154,0.22)]'
            : ''
        }
      />
    </div>
  );
}
