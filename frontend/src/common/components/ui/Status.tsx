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
  LuLock,
  LuEye,
  LuPencil,
  LuShieldAlert,
} from 'react-icons/lu';

// Vocabulary from every module currently rendering a status:
// - active/disabled: Users
// - pending/accepted/cancelled: Invitations
// - approved/denied/revoked: Access Requests, Team Dashboard
// - success/running/queued/failed/error/unknown: Data Product / DAG pipeline status
// - locked/preview: Data Catalog access-state badges
// - draft/provisioning/active/failed/suspended: Sovereign Tenants
// - changes_requested/rejected/refused: Dataspace publication review
// - info/warning/critical: Audit trail event severity

type StatusVariant =
  | 'success'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'purple'
  | 'blue'
  | 'severity-warning'
  | 'severity-critical';

interface StatusMeta {
  variant: StatusVariant;
  icon?: ReactNode;
}

const ICON_SIZE = 'h-3 w-3 flex-shrink-0';

const STATUS_MAP: Record<string, StatusMeta> = {
  active: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  draft: { variant: 'neutral', icon: <LuClock className={ICON_SIZE} /> },
  provisioning: {
    variant: 'warning',
    icon: <LuLoader className={ICON_SIZE} />,
  },
  enabled: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  accepted: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  approved: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  granted: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  consumable: { variant: 'success', icon: <LuCheck className={ICON_SIZE} /> },
  owner: { variant: 'purple', icon: <LuCheck className={ICON_SIZE} /> },
  team: { variant: 'blue', icon: <LuCheck className={ICON_SIZE} /> },
  discoverable: { variant: 'blue', icon: <LuEye className={ICON_SIZE} /> },
  not_requested: {
    variant: 'neutral',
    icon: <LuMinus className={ICON_SIZE} />,
  },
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
  rejected: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  refused: {
    variant: 'danger',
    icon: <LuShieldAlert className={ICON_SIZE} />,
  },
  changes_requested: {
    variant: 'warning',
    icon: <LuPencil className={ICON_SIZE} />,
  },
  expired: {
    variant: 'danger',
    icon: <LuAlertCircle className={ICON_SIZE} />,
  },
  info: { variant: 'blue' },
  warning: { variant: 'severity-warning' },
  critical: { variant: 'severity-critical' },
  failed: {
    variant: 'danger',
    icon: <LuAlertCircle className={ICON_SIZE} />,
  },
  deprecated: {
    variant: 'warning',
    icon: <LuAlertCircle className={ICON_SIZE} />,
  },
  error: { variant: 'danger', icon: <LuAlertCircle className={ICON_SIZE} /> },
  suspended: { variant: 'purple', icon: <LuPause className={ICON_SIZE} /> },
  locked: { variant: 'warning', icon: <LuLock className={ICON_SIZE} /> },
  preview: { variant: 'blue', icon: <LuEye className={ICON_SIZE} /> },
};

interface VariantStyle {
  pill: string;
  iconBg: string;
  dot: string;
  dotText: string;
}
const VARIANT_STYLES: Record<StatusVariant, VariantStyle> = {
  success: {
    // Deliberately not the shared --color-success token (a saturated
    // #28a745) — success-muted is a softer green scoped to the status
    // pill only; buttons/toasts/alerts keep the original success color.
    pill: 'bg-success-muted/10 text-success-muted border-success-muted/30',
    iconBg: 'bg-success-muted/20',
    dot: 'bg-success-muted',
    dotText: 'text-success-muted',
  },
  warning: {
    pill: 'bg-warning/10 text-warning border-warning/30',
    iconBg: 'bg-warning/20',
    dot: 'bg-warning',
    dotText: 'text-warning',
  },
  danger: {
    pill: 'bg-danger/10 text-danger border-danger/30',
    iconBg: 'bg-danger/20',
    dot: 'bg-danger',
    dotText: 'text-danger',
  },
  neutral: {
    pill: 'bg-secondary-100 text-secondary-700 border-secondary-300',
    iconBg: 'bg-secondary-200',
    dot: 'bg-secondary-700',
    dotText: 'text-secondary-700',
  },
  purple: {
    pill: 'bg-status-purple-bg text-purple border-status-purple-border',
    iconBg: 'bg-status-purple-border',
    dot: 'bg-purple',
    dotText: 'text-purple',
  },
  blue: {
    pill: 'bg-status-blue-bg text-info border-status-blue-border',
    iconBg: 'bg-status-blue-border',
    dot: 'bg-info',
    dotText: 'text-info',
  },
  'severity-warning': {
    pill: 'bg-warning-muted text-amber-700 border-amber-200',
    iconBg: 'bg-amber-100',
    dot: 'bg-amber-600',
    dotText: 'text-amber-700',
  },
  'severity-critical': {
    pill: 'bg-danger-muted text-red-700 border-red-200',
    iconBg: 'bg-red-100',
    dot: 'bg-red-600',
    dotText: 'text-red-700',
  },
};

export function getStatusClassName(status: string | null | undefined): string {
  const variant =
    (status ? STATUS_MAP[status.toLowerCase()] : undefined)?.variant ??
    'neutral';
  return VARIANT_STYLES[variant].pill;
}

interface StatusProps {
  status: string | null | undefined;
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
  if (!status) {
    // No status yet (a run just triggered, before Airflow reports its first state)
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border animate-pulse bg-secondary-100 border-secondary-200 ${className ?? ''}`}
      >
        <span className="w-[7px] h-[7px] rounded-full bg-secondary-300 flex-shrink-0" />
        <span className="h-2.5 w-10 rounded-full bg-secondary-200" />
      </span>
    );
  }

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
