import Link from 'next/link';
import { cn } from '@/common/utils';
import {
  notificationBannerVariants,
  NOTIFICATION_BANNER_TONES,
} from './variants';
import type { NotificationBannerProps } from './types';

export default function NotificationBanner({
  variant = 'warning',
  icon: Icon,
  title,
  description,
  action,
  className,
}: NotificationBannerProps) {
  const tone = NOTIFICATION_BANNER_TONES[variant];

  return (
    <div className={cn(notificationBannerVariants({ variant }), className)}>
      <div className="flex items-center gap-3">
        <div
          className={cn(
            'w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0',
            tone.iconWrap
          )}
        >
          <Icon className={cn('w-4 h-4', tone.icon)} />
        </div>
        <div>
          <p className={cn('text-sm font-medium', tone.title)}>{title}</p>
          {description && (
            <p className={cn('text-xs', tone.description)}>{description}</p>
          )}
        </div>
      </div>
      {action && (
        <Link
          href={action.href}
          className={cn(
            'text-sm font-medium whitespace-nowrap px-3 py-1.5 rounded-md',
            tone.action
          )}
        >
          {action.label} →
        </Link>
      )}
    </div>
  );
}
