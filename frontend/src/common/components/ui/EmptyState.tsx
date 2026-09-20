import type { ComponentType, ReactNode } from 'react';

interface EmptyStateProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  variant?: 'card' | 'flat';
  children?: ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  variant = 'card',
  children,
}: EmptyStateProps) {
  const content = (
    <div className="flex flex-col items-center text-center max-w-[437px] px-6">
      <div
        className={`${variant === 'flat' ? 'w-16 h-16 mb-4' : 'w-24 h-24 mb-8'} bg-primary-50 rounded-[16px] flex items-center justify-center`}
      >
        <Icon
          className={
            variant === 'flat'
              ? 'w-8 h-8 text-primary'
              : 'w-12 h-12 text-primary'
          }
        />
      </div>
      <h3
        className={
          variant === 'flat'
            ? 'text-[16px] font-medium text-gray-800 mb-1'
            : 'text-[24px] font-normal leading-8 text-gray-800 mb-4'
        }
        style={variant === 'card' ? { letterSpacing: '-0.6px' } : undefined}
      >
        {title}
      </h3>
      {description && (
        <p
          className={
            variant === 'flat'
              ? 'text-[14px] text-tremor-content'
              : 'text-[15px] text-tremor-content leading-6 mb-6'
          }
        >
          {description}
        </p>
      )}
      {children && <div className="mt-2">{children}</div>}
    </div>
  );

  if (variant === 'flat') {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        {content}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-[16px] border border-tremor-border overflow-hidden min-h-[463px] flex items-center justify-center">
      {content}
    </div>
  );
}
