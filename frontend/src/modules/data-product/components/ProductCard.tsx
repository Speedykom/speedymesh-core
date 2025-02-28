import { Card, Callout } from '@tremor/react';
import {
  UserGroupIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';

interface ProductCardProps {
  title: string;
  country: string;
  noConsumer: string;
  update: string;
  team: string;
  calloutTitle: string;
  edit?: () => void;
  productId: string;
  disabled?: boolean;
}
export default function ProductCard({
  title,
  country,
  noConsumer,
  update,
  team,
  calloutTitle,
  edit,
  productId,
  disabled = false,
}: ProductCardProps) {
  const disabledContent = 'XXX';

  const handleCardClick = (e: React.MouseEvent) => {
    // Prevent navigation if we're clicking the edit button or its container
    if (
      e.target instanceof Element &&
      (e.target.closest('button') ||
        e.target.closest('svg') ||
        e.target.closest('path'))
    ) {
      return;
    }

    if (!disabled) {
      window.location.href = `/data-products/${productId}`;
    }
  };

  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (edit) {
      edit();
    }
  };

  return (
    <Card
      className={`p-4 border border-gray-300 rounded shadow-md bg-white ${
        disabled ? 'opacity-60 cursor-not-allowed' : ''
      }`}
      onClick={handleCardClick}
    >
      <div style={{ pointerEvents: disabled ? 'none' : 'auto' }}>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl font-semibold text-black">
            {disabled ? disabledContent : title}
          </h2>
          {edit != undefined && !disabled && (
            <button className="relative p-2 z-20" onClick={handleEditClick}>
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

        <h3 className="mt-2 text-gray-600">
          Country: {disabled ? disabledContent : country}
        </h3>
        <h3 className="mt-2 text-gray-600">
          No of Consumers: {disabled ? disabledContent : noConsumer}
        </h3>
        <h3 className="mt-2 text-gray-600">
          Update: {disabled ? disabledContent : update}
        </h3>
        <h3 className="mt-2 text-gray-600 mb-4 flex items-center">
          <UserGroupIcon className="w-4 h-4 mr-1" />
          Team: {disabled ? disabledContent : team}
        </h3>

        {calloutTitle && !disabled && (
          <div className="w-full mb-4">
            <Callout
              icon={ExclamationTriangleIcon}
              title={calloutTitle}
              color="red"
              className="w-full"
            />
          </div>
        )}
      </div>
    </Card>
  );
}
