import { ReactNode } from 'react';
import { ReactNode } from 'react';
import {
  LuCheck,
  LuMinus,
  LuClock,
  LuX,
  LuMoreHorizontal,
  LuPause,
  LuAlertTriangle,
  LuArrowRight,
} from 'react-icons/lu';

type StatusVariant = 'success' | 'warning' | 'danger' | 'neutral';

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
   
   ,
 
    variant:
    'warning',
    ,
 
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
  running: { variant: 'warning' },
  revoked: { variant: 'warning' },
  invited: { variant: 'warning', icon: <LuArrowRight className={ICON_SIZE} /> },
  inactive: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  disabled: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  cancelled: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  denied: { variant: 'danger', icon: <LuX className={ICON_SIZE} /> },
  expired: {
    variant: 'danger',
    icon: <LuAlertTriangle className={ICON_SIZE} />,
  },
  failed: {
    variant: 'danger',
    icon: <LuAlertTriangle className={ICON_SIZE} />,
  },
  error: { variant: 'danger', icon: <LuAlertTriangle className={ICON_SIZE} /> },
  suspended: { variant: 'purple', icon: <LuPause className={ICON_SIZE} /> },
};

const VARIANT_CLASSES: Record<StatusVariant, string> = {
  success: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  warning: 'bg-yellow-50 text-yellow-600 border-yellow-200',
  danger: 'bg-red-50 text-red-500 border-red-200',
  neutral: 'bg-gray-100 text-gray-500 border-gray-200',
  purple: 'bg-purple-50 text-purple-600 border-purple-200',
  blue: 'bg-blue-50 text-blue-600 border-blue-200',
};

interface StatusProps {
  status: string;
  label?: string;
  icon?: ReactNode;
  className?: string;
}

export function Status({ status, label, icon, className }: StatusProps) {
  const meta = STATUS_MAP[status.toLowerCase()] ?? {
    variant: 'neutral' as StatusVariant,
  };
  const resolvedIcon = icon ?? meta.icon;
  return (
    <span
      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-full text-[12.5px] font-semibold border ${VARIANT_CLASSES[meta.variant]} ${className ?? ''}`}
    >
      {resolvedIcon}
      {label ?? status}
    </span>
  );
}
