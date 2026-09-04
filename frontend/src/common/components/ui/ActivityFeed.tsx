import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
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

export interface ActivityFeedItem {
  id: string;
  event_type: string;
  resource_name?: string;
  user_name?: string;
  timestamp: string;
}

export const EVENT_META: Record<string, { color: string; icon: ReactNode }> = {
  DATA_PRODUCT_CREATED: {
    color: 'rgb(var(--color-primary))',
    icon: <Package size={20} />,
  },
  DATA_PRODUCT_DELETED: {
    color: '#ef4444',
    icon: <Trash2 size={20} />,
  },
  DATA_PRODUCT_DOWNLOADED: {
    color: '#3b82f6',
    icon: <Download size={20} />,
  },
  PIPELINE_CREATED: {
    color: '#8b5cf6',
    icon: <Workflow size={20} />,
  },
  PIPELINE_DELETED: {
    color: '#ef4444',
    icon: <Trash2 size={20} />,
  },
  DATA_CONTRACT_CREATED: {
    color: '#f59e0b',
    icon: <FileCheck size={20} />,
  },
  DATA_CONTRACT_DELETED: {
    color: '#ef4444',
    icon: <Trash2 size={20} />,
  },
  ACCESS_REQUEST_SUBMITTED: {
    color: '#3b82f6',
    icon: <Clock size={20} />,
  },
  ACCESS_REQUEST_APPROVED: {
    color: '#10b981',
    icon: <CircleCheck size={20} />,
  },
  ACCESS_REQUEST_REVOKED: {
    color: '#f97316',
    icon: <CircleX size={20} />,
  },
  COMMENT_ADDED: {
    color: '#6b7280',
    icon: <MessageSquare size={20} />,
  },
  ORGANIZATION_CREATED: {
    color: 'rgb(var(--color-primary))',
    icon: <Building2 size={20} />,
  },
  USER_INVITED: {
    color: '#3b82f6',
    icon: <UserPlus size={20} />,
  },
  INVITATION_ACCEPTED: {
    color: '#10b981',
    icon: <UserCheck size={20} />,
  },
  TEAM_CREATED: {
    color: 'rgb(var(--color-primary))',
    icon: <Users size={20} />,
  },
  TEAM_ADMIN_INVITED: {
    color: '#655dfc',
    icon: <ShieldPlus size={20} />,
  },
  TEAM_ADMIN_ACCOUNT_ACTIVATED: {
    color: '#10b981',
    icon: <ShieldCheck size={20} />,
  },
  USER_DEACTIVATED: {
    color: '#ef4444',
    icon: <UserMinus size={20} />,
  },
  USER_REACTIVATED: {
    color: '#10b981',
    icon: <UserCheck size={20} />,
  },
  USER_DELETED: {
    color: '#ef4444',
    icon: <Trash2 size={20} />,
  },
};

export const DEFAULT_EVENT_META = {
  color: '#9ca3af',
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
  eventLabel,
  eventMeta,
}: {
  activities: ActivityFeedItem[];
  isLoading: boolean;
  viewAllLabel?: string;
  noActivityLabel: string;
  viewAllHref?: string;
  /** Renders the event-type label for an item; defaults to the raw type with underscores replaced by spaces. */
  eventLabel?: (eventType: string) => string;
  /** Icon/color lookup for this caller's event-type vocabulary; defaults to (and falls back to) the built-in `EVENT_META` table. */
  eventMeta?: Record<string, { color: string; icon: ReactNode }>;
}) {
  const { i18n } = useTranslation();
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
            const meta =
              (eventMeta ?? EVENT_META)[activity.event_type] ??
              DEFAULT_EVENT_META;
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
                    {eventLabel
                      ? eventLabel(activity.event_type)
                      : activity.event_type.replace(/_/g, ' ')}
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
            className="text-[13.5px] font-medium text-primary hover:underline flex items-center justify-center gap-1"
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
