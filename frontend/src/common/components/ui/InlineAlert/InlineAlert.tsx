import { CheckCircle2, XCircle, Info, AlertTriangle, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/common/utils';
import { useTranslation } from 'react-i18next';

export type InlineAlertVariant = 'success' | 'error' | 'info' | 'warning';

interface InlineAlertProps {
  variant: InlineAlertVariant;
  message: ReactNode;
  onDismiss?: () => void;
  className?: string;
  'data-testid'?: string;
}

const TONES: Record<
  InlineAlertVariant,
  { icon: typeof CheckCircle2; badge: string; icon_color: string }
> = {
  success: {
    icon: CheckCircle2,
    badge: 'bg-green-50',
    icon_color: 'text-green-600',
  },
  error: {
    icon: XCircle,
    badge: 'bg-red-50',
    icon_color: 'text-red-600',
  },
  info: {
    icon: Info,
    badge: 'bg-blue-50',
    icon_color: 'text-blue-600',
  },
  warning: {
    icon: AlertTriangle,
    badge: 'bg-amber-50',
    icon_color: 'text-amber-600',
  },
};

/**
 * Inline replacement for toast notifications — renders in the flow of a page
 * or modal instead of a fixed-position overlay, so it can never end up
 * hidden behind a popup. Neutral surface with a colored icon badge (rather
 * than a tinted fill) so it reads as the same system as the floating
 * GlobalNotificationBanner instead of two different alert styles.
 */
export default function InlineAlert({
  variant,
  message,
  onDismiss,
  className,
  'data-testid': dataTestId,
}: InlineAlertProps) {
  const { t } = useTranslation();
  const tone = TONES[variant];
  const Icon = tone.icon;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      data-testid={dataTestId}
      className={cn(
        'inline-alert flex items-start gap-2.5 px-3.5 py-3 rounded-[10px] border border-tremor-border bg-white text-sm',
        className
      )}
    >
      <div
        className={cn(
          'flex items-center justify-center w-6 h-6 rounded-[7px] shrink-0',
          tone.badge,
          tone.icon_color
        )}
      >
        <Icon className="w-3.5 h-3.5" />
      </div>
      <p className="flex-1 pt-0.5 leading-5 text-tremor-content-strong">
        {message}
      </p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('shared.dismiss')}
          className="inline-alert-dismiss shrink-0 w-[22px] h-[22px] rounded-[6px] flex items-center justify-center text-tremor-content-subtle hover:bg-tremor-background-muted hover:text-tremor-content-strong"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
