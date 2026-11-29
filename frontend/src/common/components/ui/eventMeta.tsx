import type { ReactNode } from 'react';
import {
  Ban,
  Building2,
  Cable,
  Circle,
  CircleCheck,
  ClipboardCheck,
  CircleX,
  Clock,
  DatabaseBackup,
  Download,
  FileCheck,
  FilePen,
  FileUp,
  FileX,
  KeyRound,
  LockKeyhole,
  MessageSquareWarning,
  Package,
  Plug,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldMinus,
  ShieldPlus,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Unplug,
  UserCheck,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  UserX,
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
  ACCESS_REQUEST_DENIED: {
    color: '#ef4444',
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
  ORGANIZATION_DELETED: {
    color: '#ef4444',
    icon: <Trash2 size={20} />,
  },
  TEAM_DELETED: {
    color: '#ef4444',
    icon: <Trash2 size={20} />,
  },
  ROLE_UPDATED: {
    color: '#f59e0b',
    icon: <UserCog size={20} />,
  },
  POLICY_TEAM_MEMBER_REMOVED: {
    color: '#ef4444',
    icon: <UserMinus size={20} />,
  },
  SYSTEM_RESTORE_TRIGGERED: {
    color: '#f97316',
    icon: <DatabaseBackup size={20} />,
  },
  INVITATION_CANCELLED: {
    color: '#f97316',
    icon: <UserX size={20} />,
  },
  INVITATION_RESENT: {
    color: '#3b82f6',
    icon: <Send size={20} />,
  },
  PASSWORD_CHANGED: {
    color: '#3b82f6',
    icon: <KeyRound size={20} />,
  },
  PASSWORD_RESET_COMPLETED: {
    color: '#10b981',
    icon: <LockKeyhole size={20} />,
  },
  DATASPACE_PUBLICATION_DRAFT_CREATED: {
    color: 'rgb(var(--color-primary))',
    icon: <FilePen size={20} />,
  },
  DATASPACE_PUBLICATION_DRAFT_DISCARDED: {
    color: '#f97316',
    icon: <FileX size={20} />,
  },
  DATASPACE_PUBLICATION_SUBMITTED: {
    color: '#3b82f6',
    icon: <FileUp size={20} />,
  },
  DATASPACE_PUBLICATION_WITHDRAWN: {
    color: '#f97316',
    icon: <Undo2 size={20} />,
  },
  DATASPACE_PUBLICATION_TEAM_APPROVED: {
    color: '#10b981',
    icon: <CircleCheck size={20} />,
  },
  DATASPACE_PUBLICATION_TEAM_REJECTED: {
    color: '#ef4444',
    icon: <CircleX size={20} />,
  },
  DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED: {
    color: '#f59e0b',
    icon: <MessageSquareWarning size={20} />,
  },
  DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  DATASPACE_PUBLICATION_APPROVED: {
    color: '#10b981',
    icon: <CircleCheck size={20} />,
  },
  DATASPACE_PUBLICATION_APPROVAL_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  DATASPACE_PUBLICATION_REJECTED: {
    color: '#ef4444',
    icon: <CircleX size={20} />,
  },
  DATASPACE_PUBLICATION_REVOKED: {
    color: '#f97316',
    icon: <Ban size={20} />,
  },
  DATASPACE_PUBLICATION_REVOKE_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  DATASPACE_ROLE_GRANTED: {
    color: '#655dfc',
    icon: <ShieldPlus size={20} />,
  },
  DATASPACE_ROLE_REVOKED: {
    color: '#f97316',
    icon: <ShieldMinus size={20} />,
  },
  DATASPACE_ROLE_CHANGE_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  DATASPACE_CONNECTOR_SCOPE_CHANGED: {
    color: '#f59e0b',
    icon: <Cable size={20} />,
  },
  MCP_GRANT_CREATED: {
    color: 'rgb(var(--color-primary))',
    icon: <Plug size={20} />,
  },
  MCP_GRANT_REVOKED: {
    color: '#f97316',
    icon: <Unplug size={20} />,
  },
  MCP_GRANT_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  MCP_TOOL_CALL_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  PASSWORD_VERIFICATION_FAILED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  EMAIL_CHANGE_PASSWORD_REJECTED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
  DATASPACE_PUBLICATION_CHANGES_REQUESTED: {
    color: '#f59e0b',
    icon: <MessageSquareWarning size={20} />,
  },
  DATASPACE_PUBLICATION_RULEBOOK_CHECKED: {
    color: '#3b82f6',
    icon: <ClipboardCheck size={20} />,
  },
  DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED: {
    color: '#f59e0b',
    icon: <SlidersHorizontal size={20} />,
  },
  DATASPACE_TEAM_REVIEW_SETTING_CHANGED: {
    color: '#f59e0b',
    icon: <SlidersHorizontal size={20} />,
  },
  CONNECTION_ADDRESS_CHANGED: {
    color: '#f59e0b',
    icon: <Cable size={20} />,
  },
  TEAM_MEMBER_ADD_DENIED: {
    color: '#f97316',
    icon: <ShieldAlert size={20} />,
  },
};

export const DEFAULT_EVENT_META = {
  color: '#9ca3af',
  icon: <Circle size={20} />,
};
