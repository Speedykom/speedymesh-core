import { forwardRef, useEffect, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/common/utils';
import { logger } from '@/common/utils/logger';
import { buttonVariants } from './variants';
import { hoverAnimationClasses } from './effects';
import type { ButtonIconComponent, ButtonProps } from './types';

function renderIcon(
  icon: ButtonIconComponent | undefined,
  loading: boolean,
  loadingIndicator: ReactNode | undefined
) {
  if (loading) {
    return (
      loadingIndicator ?? (
        <Loader2 className="shrink-0 animate-spin" aria-hidden="true" />
      )
    );
  }

  if (!icon) {
    return null;
  }

  const Icon = icon;
  return <Icon className="shrink-0" aria-hidden="true" />;
}

function renderBadge(badge: ReactNode, badgeClassName: string | undefined) {
  if (!badge) {
    return null;
  }

  return (
    <span
      className={cn('absolute -top-1 -right-1', badgeClassName)}
      aria-hidden="true"
    >
      {badge}
    </span>
  );
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size,
      type = 'button',
      icon,
      iconPlacement = 'start',
      hoverAnimation = 'none',
      loading = false,
      loadingIndicator,
      badge,
      badgeClassName,
      disabled,
      className,
      children,
      'aria-label': ariaLabel,
      ...props
    },
    ref
  ) => {
    const iconOnly =
      children === undefined || children === null || children === '';
    const compact = iconOnly && variant !== 'link';
    const isDisabled = disabled || loading;
    const iconNode = renderIcon(icon, loading, loadingIndicator);

    useEffect(() => {
      if (process.env.NODE_ENV !== 'production' && iconOnly && !ariaLabel) {
        logger.error(
          'Button: an icon-only button (no `children`) requires an `aria-label` for screen readers.'
        );
      }
    }, [iconOnly, ariaLabel]);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        aria-label={ariaLabel}
        data-loading={loading || undefined}
        className={cn(
          buttonVariants({ variant, size, compact }),
          hoverAnimationClasses[hoverAnimation],
          badge && 'relative',
          className
        )}
        {...props}
      >
        {iconPlacement === 'start' && iconNode}
        {children}
        {iconPlacement === 'end' && iconNode}
        {renderBadge(badge, badgeClassName)}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;
