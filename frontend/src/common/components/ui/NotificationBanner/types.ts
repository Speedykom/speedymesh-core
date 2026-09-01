import type { ElementType, ReactNode } from 'react';

export interface NotificationBannerAction {
  label: string;
  href: string;
}

export interface NotificationBannerProps {
  /** 'warning' (amber, default) for things awaiting attention; 'danger' (red) for rejections/declines/failures. */
  variant?: 'warning' | 'danger';
  icon: ElementType;
  title: ReactNode;
  description?: ReactNode;
  /** Rendered as a right-aligned link ("label →"). Omit if the banner is informational only. */
  action?: NotificationBannerAction;
  className?: string;
}
