import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import type { ActivityItem } from '@/modules/superadmin-dashboard/interface';
import {
  Building2,
  Circle,
  CircleCheck,
  CircleX,
  Clock,
  Download,
  FileCheck,
  MessageSquare,
  Package,
  ShieldCheck,
  ShieldPlus,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Workflow,
} from 'lucide-react';

export const EVENT_META: Record<string, { color: string; icon: ReactNode }> = {
  DATA_PRODUCT_CREATED: {
    color: '#5ca69e',
    icon: <Package size={20} />,
  },
  DATA_PRODUCT_DELETED: {
    color: '#5ca69e',
    icon: <Trash2 size={20} />,
  },
  DATA_PRODUCT_DOWNLOADED: {
    color: '#5ca69e',
    icon: <Download size={20} />,
  },
  PIPELINE_CREATED: {
    color: '#5ca69e',
    icon: <Workflow size={20} />,
  },
  PIPELINE_DELETED: {
    color: '#5ca69e',
    icon: <Trash2 size={20} />,
  },
  DATA_CONTRACT_CREATED: {
    color: '#5ca69e',
    icon: <FileCheck size={20} />,
  },
  DATA_CONTRACT_DELETED: {
    color: '#5ca69e',
    icon: <Trash2 size={20} />,
  },
  ACCESS_REQUEST_SUBMITTED: {
    color: '#5ca69e',
    icon: <Clock size={20} />,
  },
  ACCESS_REQUEST_APPROVED: {
    color: '#5ca69e',
    icon: <CircleCheck size={20} />,
  },
  ACCESS_REQUEST_REVOKED: {
    color: '#5ca69e',
    icon: <CircleX size={20} />,
  },
  COMMENT_ADDED: {
    color: '#5ca69e',
    icon: <MessageSquare size={20} />,
  },
  ORGANIZATION_CREATED: {
    color: '#5ca69e',
    icon: <Building2 size={20} />,
  },
  USER_INVITED: {
    color: '#5ca69e',
    icon: <UserPlus size={20} />,
  },
  INVITATION_ACCEPTED: {
    color: '#5ca69e',
    icon: <UserCheck size={20} />,
  },
  TEAM_CREATED: {
    color: '#5ca69e',
    icon: <Users size={20} />,
  },
  TEAM_ADMIN_INVITED: {
    color: '#5ca69e',
    icon: <ShieldPlus size={20} />,
  },
  TEAM_ADMIN_ACCOUNT_ACTIVATED: {
    color: '#5ca69e',
    icon: <ShieldCheck size={20} />,
  },
  USER_DEACTIVATED: {
    color: '#5ca69e',
    icon: <UserMinus size={20} />,
  },
  USER_REACTIVATED: {
    color: '#5ca69e',
    icon: <UserCheck size={20} />,
  },
  USER_DELETED: {
    color: '#5ca69e',
    icon: <Trash2 size={20} />,
  },
};

export const SUPER_ADMIN_EVENT_TYPES = new Set([
  'ORGANIZATION_CREATED',
  'USER_INVITED',
  'INVITATION_ACCEPTED',
  'USER_DEACTIVATED',
  'USER_REACTIVATED',
  'USER_DELETED',
]);

export const DATA_SCOPE_EVENT_TYPES = new Set([
  'DATA_PRODUCT_CREATED',
  'DATA_PRODUCT_DELETED',
  'DATA_PRODUCT_DOWNLOADED',
  'PIPELINE_CREATED',
  'PIPELINE_DELETED',
  'DATA_CONTRACT_CREATED',
  'DATA_CONTRACT_DELETED',
]);

export const DEFAULT_EVENT_META = {
  color: '#5ca69e',
  icon: <Circle size={20} />,
};

export function formatRelativeTime(isoString: string, locale: string): string {
  const diff = (new Date(isoString).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 2592000) return rtf.format(Math.round(diff / 86400), 'day');
  return rtf.format(Math.round(diff / 2592000), 'month');
}

const activityContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.85 } },
};

const activityItem = {
  hidden: { opacity: 0, x: -16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.38, ease: 'easeOut' },
  },
};

export function ActivityFeed({
  activities,
  isLoading,
  viewAllLabel,
  noActivityLabel,
  viewAllHref,
}: {
  activities: ActivityItem[];
  isLoading: boolean;
  viewAllLabel?: string;
  noActivityLabel: string;
  viewAllHref?: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {isLoading ? (
        <div className="flex flex-col gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex gap-4 py-4 animate-pulse">
              <div className="w-5 h-5 rounded-full bg-gray-200 flex-shrink-0 mt-0.5" />
              <div className="flex-1 space-y-2">
                <div className="h-3 bg-gray-200 rounded w-1/4" />
                <div className="h-3 bg-gray-100 rounded w-1/2" />
                <div className="h-2 bg-gray-100 rounded w-1/6" />
              </div>
            </div>
          ))}
        </div>
      ) : activities.length === 0 ? (
        <p className="text-[14px] text-gray-400 text-center py-8">
          {noActivityLabel}
        </p>
      ) : (
        <motion.div
          className="flex flex-col"
          variants={activityContainer}
          initial="hidden"
          animate="visible"
        >
          {activities.map((activity, idx) => {
            const meta = EVENT_META[activity.event_type] ?? DEFAULT_EVENT_META;
            const isLast = idx === activities.length - 1;
            return (
              <motion.div
                key={activity.id}
                variants={activityItem}
                className={`flex items-start gap-4 py-5 ${isLast ? 'last:border-0 last:pb-0' : 'border-b border-gray-100'}`}
              >
                <div
                  className="flex-shrink-0 mt-0.5"
                  style={{ color: meta.color }}
                >
                  {meta.icon}
                </div>
                <div>
                  <h3 className="text-[14px] font-medium text-gray-900">
                    {t(`homeDashboard.eventType.${activity.event_type}`, {
                      defaultValue: activity.event_type.replace(/_/g, ' '),
                    })}
                  </h3>
                  {(activity.resource_name || activity.user_name) && (
                    <p className="text-[13px] text-gray-500 mt-1">
                      {[activity.resource_name, activity.user_name]
                        .filter(Boolean)
                        .join(' — ')}
                    </p>
                  )}
                  <p className="text-[12px] text-gray-400 mt-1.5">
                    {formatRelativeTime(activity.timestamp, i18n.language)}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {!isLoading && activities.length > 0 && viewAllHref && viewAllLabel && (
        <motion.div
          className="mt-8 text-center pb-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.15, duration: 0.4 }}
        >
          <Link
            href={viewAllHref}
            className="text-[13.5px] font-medium text-[#5ca69e] hover:underline flex items-center justify-center gap-1"
          >
            {viewAllLabel}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </Link>
        </motion.div>
      )}
    </>
  );
}
