import { ReactNode } from 'react';

type StatusVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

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
  running: 'info',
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
  info: 'bg-blue-50 text-blue-600 border-blue-200',
  neutral: 'bg-gray-100 text-gray-500 border-gray-200',
};

interface StatusProps {
  status: string;
  label?: string; // pass a translated label; falls back to the raw status
  icon?: ReactNode;
}

export function Status({ status, label, icon }: StatusProps) {
  const variant = STATUS_VARIANT_MAP[status.toLowerCase()] ?? 'neutral';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12.5px] font-semibold border ${VARIANT_CLASSES[variant]}`}
    >
      {icon}
      {label ?? status}
    </span>
  );
}
