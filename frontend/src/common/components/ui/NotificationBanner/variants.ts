import { cva } from 'class-variance-authority';

export const notificationBannerVariants = cva(
  'border rounded-[12px] p-4 flex items-center justify-between gap-4',
  {
    variants: {
      variant: {
        warning: 'bg-amber-50 border-amber-200',
        danger: 'bg-red-50 border-red-200',
      },
    },
    defaultVariants: {
      variant: 'warning',
    },
  }
);

/**
 * The container's bg/border comes from `notificationBannerVariants` (cva, so
 * callers can still override/extend via `className`). The icon chip, title,
 * description, and action-link tints below are a fixed per-variant palette
 * with no further customization surface, so a plain lookup is clearer here
 * than four more single-purpose cva calls.
 */
export const NOTIFICATION_BANNER_TONES = {
  warning: {
    iconWrap: 'bg-amber-100',
    icon: 'text-amber-700',
    title: 'text-amber-900',
    description: 'text-amber-800/80',
    action: 'text-amber-900 hover:text-amber-950 hover:bg-amber-100',
  },
  danger: {
    iconWrap: 'bg-red-100',
    icon: 'text-red-700',
    title: 'text-red-900',
    description: 'text-red-800/80',
    action: 'text-red-900 hover:text-red-950 hover:bg-red-100',
  },
} as const;
