import { Card, Badge } from '@tremor/react';
import { UserGroupIcon, BoltIcon } from '@heroicons/react/24/outline';
import { FaRegEdit, FaUsers } from 'react-icons/fa';
import { useTranslation } from 'react-i18next';

interface ProductCardProps {
  title: string;
  organization: string;
  noConsumer: string;
  update: string;
  team: string;
  edit?: () => void;
  productId: string;
  selectable?: boolean;
  isSelected?: boolean;
  onSelect?: (productId: string) => void;
  disabled?: boolean;
  isLightweight?: boolean;
  dagStatus?: string;
}

export default function ProductCard({
  title,
  organization,
  noConsumer,
  update,
  team,
  edit,
  productId,
  selectable = false,
  isSelected = false,
  onSelect,
  disabled = false,
  isLightweight = false,
  dagStatus,
}: ProductCardProps) {
  const { t } = useTranslation();
  const disabledContent = 'XXX';

  const statusColorMap: Record<string, { color: string; label: string }> = {
    success: { color: 'green', label: t('dataProduct.status.success') },
    running: { color: 'yellow', label: t('dataProduct.status.running') },
    queued: { color: 'yellow', label: t('dataProduct.status.queued') },
    pending: { color: 'gray', label: t('dataProduct.status.pending') },
    failed: { color: 'red', label: t('dataProduct.status.failed') },
    error: { color: 'red', label: t('dataProduct.status.error') },
    unknown: { color: 'gray', label: t('dataProduct.status.unknown') },
  };
  const normalized = (dagStatus || '').toLowerCase();
  const statusMeta = statusColorMap[normalized] || statusColorMap['unknown'];

  const handleCheckboxClick = (event: React.MouseEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (onSelect) onSelect(productId);
  };

  return (
    <Card
      className={`p-4 border rounded shadow-md bg-white relative 
    min-h-[220px] flex flex-col justify-between
    ${disabled ? 'opacity-60 cursor-not-allowed border-gray-300' : ''}
    ${isSelected ? 'border-blue-500 bg-blue-50' : 'border-gray-300'}`}
    >
      <div
        onClick={() => {
          if (!disabled) {
            window.location.href = `/data-products/${productId}`;
          }
        }}
        style={{ pointerEvents: disabled ? 'none' : 'auto' }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <h2
              className="text-2xl font-semibold text-black truncate max-w-[180px]"
              title={disabled ? disabledContent : title}
            >
              {disabled ? disabledContent : title}
            </h2>

            {isLightweight && !disabled && (
              <Badge color="blue" icon={BoltIcon} className="ml-2">
                Lightweight
              </Badge>
            )}

            {!disabled && dagStatus && (
              <Badge color={statusMeta.color as any} className="ml-2">
                {statusMeta.label}
              </Badge>
            )}
          </div>

          {edit != undefined && !disabled && (
            <button
              className="relative z-20"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                edit();
              }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1}
                stroke="gray"
                width={25}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10"
                />
              </svg>
            </button>
          )}
        </div>

        <h3 className="text-gray-600 text-sm">
          {disabled ? disabledContent : organization}
        </h3>

        <div className="my-3 space-y-1 max-h-[120px] overflow-hidden">
          <h3 className="text-sm text-gray-600 flex items-center">
            <FaUsers className="w-4 h-4 mr-1" />
            {t('dataProduct.list.consumers')}{' '}
            {disabled ? disabledContent : noConsumer}
          </h3>

          <h3 className="text-sm text-gray-600 mb-4 flex items-center">
            <FaRegEdit className="w-4 h-4 mr-1" />
            {t('dataProduct.list.lastUpdate')}{' '}
            {disabled ? disabledContent : update}
          </h3>

          <h3 className="text-sm text-gray-600 mb-4 flex items-center">
            <UserGroupIcon className="w-4 h-4 mr-1" />
            {t('dataProduct.list.team')} {disabled ? disabledContent : team}
          </h3>
        </div>
      </div>

      {selectable && (
        <input
          type="checkbox"
          className="absolute bottom-4 right-4 w-5 h-5 cursor-pointer"
          checked={isSelected}
          onClick={handleCheckboxClick}
          aria-label={`Select ${title}`}
        />
      )}
    </Card>
  );
}
