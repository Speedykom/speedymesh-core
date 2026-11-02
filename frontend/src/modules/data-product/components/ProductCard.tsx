import React from 'react';
import { Edit3, Eye, Trash2, Check, MousePointerClick } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/router';
import EntityCard from '@/common/components/ui/EntityCard';
import CardActionMenu from '@/common/components/ui/CardActionMenu';
import AccessTypeBadge from './AccessTypeBadge';
import { ConformityBadge } from './conformity/ConformityBadge';
import type { Conformity } from '../interface';
import { Status } from '@/common/components/ui/Status';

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
  accessType?: string;
  conformity?: Conformity | null;
  onDelete?: () => void;
  /** Given when the person may edit this product (owner or editor). */
  onEdit?: () => void;
  variant?: 'grid' | 'list';
}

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
  accessType,
  conformity,
  onDelete,
  onEdit,
  variant = 'grid',
}: ProductCardProps) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = React.useState(false);
  const router = useRouter();

  const statusLabel = dagStatus
    ? t(`dataProduct.status.${dagStatus.toLowerCase()}`, {
        defaultValue: dagStatus,
      })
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
    ...(accessType
      ? [
          {
            label: t('dataProduct.list.visibilityLabel'),
            value: disabled ? (
              '···'
            ) : (
              <span className="flex flex-wrap gap-1">
                <AccessTypeBadge accessType={accessType} />
                <ConformityBadge conformity={conformity} />
              </span>
            ),
          },
        ]
      : []),
    ...(tags.length > 0 && !disabled
      ? [
          {
            label: t('dataProduct.tags'),
            value: (
              <span className="flex flex-wrap gap-1">
                {tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="text-[11px] text-primary bg-[rgba(86,160,154,0.1)] px-2 py-0.5 rounded-full"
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
    ...(accessType
      ? [
          {
            label: t('dataProduct.list.visibilityLabel'),
            value: disabled ? (
              '···'
            ) : (
              <span className="flex flex-wrap gap-1">
                <AccessTypeBadge accessType={accessType} />
                <ConformityBadge conformity={conformity} />
              </span>
            ),
          },
        ]
      : []),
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
            ? 'bg-primary text-white border-primary'
            : 'bg-primary-50 text-primary border-primary hover:bg-primary-100'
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
      onClick: () =>
        router.push(`/data-products/${productId}?from=my-data-products`),
    };
    if (onEdit || onDelete) {
      secondaryAction = (
        <CardActionMenu
          onOpenChange={setMenuOpen}
          items={[
            ...(onEdit
              ? [
                  {
                    key: 'edit',
                    label: t('buttons.edit'),
                    icon: Edit3,
                    onClick: onEdit,
                    testId: 'dp-edit-button',
                  },
                ]
              : []),
            ...(onDelete
              ? [
                  {
                    key: 'delete',
                    label: t('buttons.delete'),
                    icon: Trash2,
                    onClick: onDelete,
                    danger: true,
                    testId: 'dp-delete-button',
                  },
                ]
              : []),
          ]}
        />
      );
    }
  } else {
    secondaryAction = <div className="flex-1 h-9 rounded-[6px] bg-gray-100" />;
  }

  return (
    <div data-testid="dp-card">
      <EntityCard
        variant={variant}
        title={disabled ? '···' : title}
        status={
          statusLabel && dagStatus ? (
            <Status status={dagStatus} label={statusLabel} />
          ) : undefined
        }
        metadata={metadata}
        primaryAction={primaryAction}
        secondaryAction={secondaryAction}
        disabled={disabled}
        isSelected={selectable ? isSelected : undefined}
        className={[
          selectable && isSelected
            ? '!border-primary shadow-[0_0_0_4px_rgba(86,160,154,0.22)]'
            : '',
          menuOpen ? 'z-10' : '',
        ].join(' ')}
      />
    </div>
  );
}
