import { Card, Callout, Badge } from '@tremor/react';
import {
  UserGroupIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  BoltIcon,
} from '@heroicons/react/24/outline';
import { FaRegEdit, FaUsers } from 'react-icons/fa';
import { useGetProcessHistoryByIdQuery } from '@/modules/process/process';

interface ProductCardProps {
  title: string;
  organization: string;
  noConsumer: string;
  update: string;
  team: string;
  calloutTitle: string;
  edit?: () => void;
  productId: string;
  selectable?: boolean;
  isSelected?: boolean;
  onSelect?: (productId: string) => void;
  disabled?: boolean;
  isLightweight?: boolean;
}

export default function ProductCard({
  title,
  organization,
  noConsumer,
  update,
  team,
  calloutTitle,
  edit,
  productId,
  selectable = false,
  isSelected = false,
  onSelect,
  disabled = false,
  isLightweight = false,
}: ProductCardProps) {
  const { data, isSuccess } = useGetProcessHistoryByIdQuery(title);
  const status =
    isSuccess && data?.dag_runs?.length > 0 ? data.dag_runs[0].state : 'failed';

  const disabledContent = 'XXX';

  const handleCheckboxClick = (event: React.MouseEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (onSelect) onSelect(productId);
  };

  return (
    <Card
      className={`p-4 border rounded shadow-md bg-white relative ${
        disabled ? 'opacity-60 cursor-not-allowed border-gray-300' : ''
      } ${isSelected ? 'border-blue-500 bg-blue-50' : 'border-gray-300'}`}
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
            <h2 className="text-2xl font-semibold text-black break-all">
              {disabled ? disabledContent : title}
            </h2>
            {isLightweight && !disabled && (
              <Badge color="blue" icon={BoltIcon} className="ml-2">
                Lightweight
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
        <div className="my-3 space-y-1">
          <h3 className="text-sm text-gray-600 flex items-center">
            <FaUsers className="w-4 h-4 mr-1" />
            Consumers: {disabled ? disabledContent : noConsumer}
          </h3>
          <h3 className="text-sm text-gray-600 mb-4 flex items-center">
            <FaRegEdit className="w-4 h-4 mr-1" />
            Last Update: {disabled ? disabledContent : update}
          </h3>
          <h3 className="text-sm text-gray-600 mb-4 flex items-center">
            <UserGroupIcon className="w-4 h-4 mr-1" />
            Team: {disabled ? disabledContent : team}
          </h3>
        </div>
        {calloutTitle && !disabled && (
          <div className="w-full mb-4">
            {status === 'running' ? (
              <Callout
                icon={CheckCircleIcon}
                title={calloutTitle}
                color="green"
                className="w-full"
              />
            ) : (
              <Callout
                icon={ExclamationTriangleIcon}
                title={calloutTitle}
                color="red"
                className="w-full"
              />
            )}
          </div>
        )}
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
