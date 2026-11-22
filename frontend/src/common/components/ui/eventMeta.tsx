import type { ReactNode } from 'react';
import {
  Building2,
  Circle,
  CircleCheck,
  CircleX,
  Clock,
  Download,
  FileCheck,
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

// The icon and colour of each event type in an activity feed. Kept apart from
// ActivityFeed so a list that only needs the icons (the audit trail) does not
// pull in the feed and its loader.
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
