import type { ReactNode } from 'react';
import {
  ArrowLeftRight,
  ClipboardCheck,
  FileText,
  Handshake,
  Inbox,
  Send,
  UserCog,
  type LucideIcon,
} from 'lucide-react';
import {
  ACTIVITY_EVENT_TYPES,
  activityGroupOf,
  activityTone,
  type ActivityGroup,
  type ActivityTone,
} from '../activity';

// Each dataspace event's icon (its group's) and color (its tone), for the feed
// and the event's detail.

const GROUP_ICONS: Record<ActivityGroup, LucideIcon> = {
  publications: FileText,
  reviews: ClipboardCheck,
  roles: UserCog,
  receivedRequests: Inbox,
  sentRequests: Send,
  negotiations: Handshake,
  transfers: ArrowLeftRight,
};

const TONE_COLORS: Record<ActivityTone, string> = {
  positive: '#059669',
  negative: '#dc2626',
  neutral: 'rgb(var(--color-primary))',
};

export function activityEventMeta(type: string): {
  color: string;
  icon: ReactNode;
} {
  const Icon = GROUP_ICONS[activityGroupOf(type) ?? 'publications'];
  return { color: TONE_COLORS[activityTone(type)], icon: <Icon size={20} /> };
}

export const ACTIVITY_EVENT_META: Record<
  string,
  { color: string; icon: ReactNode }
> = Object.fromEntries(
  ACTIVITY_EVENT_TYPES.map((type) => [type, activityEventMeta(type)])
);
