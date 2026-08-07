import { ReactNode } from 'react';
import {
  LuCheck,
  LuMinus,
  LuClock,
  LuX,
  LuMoreHorizontal,
  LuPause,
  LuAlertCircle,
  LuArrowRight,
  LuLoader,
} from 'react-icons/lu';

// Vocabulary from every module currently rendering a status:
// - active/disabled: Users
// - pending/accepted/cancelled: Invitations
// - approved/denied/revoked: Access Requests, Team Dashboard
// - success/running/queued/failed/error/unknown: Data Product / DAG pipeline status

type StatusVariant =
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'purple'
  | 'blue';

interface StatusMeta {
  variant: StatusVariant;
  icon?: ReactNode;
}

const ICON_SIZE = 'h-3 w-3 flex-shrink-0';

const STATUS_MAP: Record<string, StatusMeta> = {
  active: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  enabled: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  accepted: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  approved: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  success: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  verified: { variant: 'blue', icon: <LuCheck className={ICON_SIZE} /> },
  no_admin: { variant: 'neutral', icon: <LuMinus className={ICON_SIZE} /> },
  unknown: { variant: 'neutral' },
  awaiting_admin: {
    variant: 'warning',
    icon: <LuClock className={ICON_SIZE} />,
  },
  pending: {
    variant: 'warning',
    icon: <LuMoreHorizontal className={ICON_SIZE} />,
  },
  queued: {
    variant: 'warning',
    icon: <LuMoreHorizontal className={ICON_SIZE} />,
  },
  running: { variant: 'warning', icon: <LuLoader className={ICON_SIZE} /> },
  revoked: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  invited: { variant: 'warning', icon: <LuArrowRight className={ICON_SIZE} /> },
  inactive: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  disabled: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  cancelled: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  denied: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  expired: {
    variant: 'danger',
    icon: <LuAlertCircle className={ICON_SIZE} />,
  },
  failed: {
    variant: 'danger',
    icon: <LuAlertCircle className={ICON_SIZE} />,
  },
  error: { variant: 'danger', icon: <LuAlertCircle className={ICON_SIZE} /> },
  suspended: { variant: 'purple', icon: <LuPause className={ICON_SIZE} /> },
};

interface VariantStyle {
  pill: string;
  iconBg: string;
  dot: string;
  dotText: string;
}
const VARIANT_STYLES: Record<StatusVariant, VariantStyle> = {
  success: {
    pill: 'bg-emerald-100 text-emerald-700 border-emerald-400',
    iconBg: 'bg-emerald-200',
    dot: 'bg-emerald-700',
    dotText: 'text-emerald-700',
  },
  warning: {
    pill: 'bg-amber-100 text-amber-700 border-amber-400',
    iconBg: 'bg-amber-200',
    dot: 'bg-amber-700',
    dotText: 'text-amber-700',
  },
  danger: {
    pill: 'bg-red-100 text-red-700 border-red-400',
    iconBg: 'bg-red-200',
    dot: 'bg-red-700',
    dotText: 'text-red-700',
  },
  neutral: {
    pill: 'bg-gray-100 text-gray-700 border-gray-400',
    iconBg: 'bg-gray-200',
    dot: 'bg-gray-700',
    dotText: 'text-gray-700',
  },
  purple: {
    pill: 'bg-violet-100 text-violet-700 border-violet-400',
    iconBg: 'bg-violet-200',
    dot: 'bg-violet-700',
    dotText: 'text-violet-700',
  },
  blue: {
    pill: 'bg-blue-100 text-blue-700 border-blue-400',
    iconBg: 'bg-blue-200',
    dot: 'bg-blue-700',
    dotText: 'text-blue-700',
  },
};

interface StatusProps {
  status: string;
  label?: string;
  icon?: ReactNode;
  className?: string;
  display?: 'badge' | 'dot';
}

export function Status({
  status,
  label,
  icon,
  className,
  display = 'badge',
}: StatusProps) {
  const meta = STATUS_MAP[status.toLowerCase()] ?? {
    variant: 'neutral' as StatusVariant,
  };
  const styles = VARIANT_STYLES[meta.variant];
  const text = label ?? status;

  if (display === 'dot') {
    return (
      <span
        className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-full text-[12.5px] font-semibold border ${styles.pill} ${className ?? ''}`}
      >
        <span
          className={`w-[7px] h-[7px] rounded-full flex-shrink-0 ${styles.dot}`}
        />
        {text}
      </span>
    );
  }

  const resolvedIcon = icon ?? meta.icon;
  return (
    <span
      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-full text-[12.5px] font-semibold border ${styles.pill} ${className ?? ''}`}
    >
      {resolvedIcon && (
        <span
          className={`inline-flex items-center justify-center rounded-full p-0.5 ${styles.iconBg}`}
        >
          {resolvedIcon}
        </span>
      )}
      {text}
    </span>
  );
}
