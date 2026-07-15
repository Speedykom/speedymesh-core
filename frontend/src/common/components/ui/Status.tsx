import { ReactNode } from 'react';

type StatusVariant = 'success' | 'warning' | 'danger' | 'neutral';

// Vocabulary from every module currently rendering a status:
// - active/disabled: Users
// - pending/accepted/cancelled: Invitations
// - approved/denied/revoked: Access Requests, Team Dashboard
// - success/running/queued/failed/error/unknown: Data Product / DAG pipeline status

const STATUS_VARIANT_MAP: Record<string, StatusVariant> = {
  active: 'success',
  enabled: 'success',
  accepted: 'success',
  approved: 'success',
  success: 'success',
  pending: 'warning',
  queued: 'warning',
  revoked: 'warning',
  running: 'warning',
  disabled: 'danger',
  inactive: 'danger',
  cancelled: 'danger',
  denied: 'danger',
  failed: 'danger',
  error: 'danger',
  unknown: 'neutral',
};

const VARIANT_CLASSES: Record<StatusVariant, string> = {
  success: 'bg-emerald-50 text-emerald-600 border-emerald-200',
  warning: 'bg-yellow-50 text-yellow-600 border-yellow-200',
  danger: 'bg-red-50 text-red-500 border-red-200',
  neutral: 'bg-gray-100 text-gray-500 border-gray-200',
};

interface StatusProps {
  status: string;
  label?: string;
  icon?: ReactNode;
  className?: string;
}

export function Status({ status, label, icon, className }: StatusProps) {
  const variant = STATUS_VARIANT_MAP[(status ?? '').toLowerCase()] ?? 'neutral';
  return (
    <span
      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-md text-[12.5px] font-semibold border ${VARIANT_CLASSES[variant]} ${className ?? ''}`}
    >
      {icon}
      {label ?? status}
    </span>
  );
}
