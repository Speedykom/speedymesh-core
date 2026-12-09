// The organization's dataspace activity (dataspace-activity/), for the Audit page and tab.

import type { ActivityFeedItem } from '@/common/components/ui/ActivityFeed';
import { labelHasWords, namingWords } from '@/common/utils/searchText';
import { classifyReviewError, reasonKeyFor } from './review-errors';

export type ApiActivityActorType = 'user' | 'connector' | 'system';

export type ApiActivityResourceType =
  | 'dataspace_publication'
  | 'user'
  | 'dataspace_asset'
  | 'dataspace_transfer'
  | 'dataspace_outgoing_request';

export interface ApiActivityRow {
  id: string;
  time: string;
  type: string;
  actor: {
    type: ApiActivityActorType;
    user_id: string | null;
    display_name: string | null;
  };
  resource: {
    type: ApiActivityResourceType;
    id: string;
    publication_id: number | null;
    product_name: string | null;
  };
  // The outside organization the row is about: who asked for or received our
  // data, or whom we asked. The name is the one its connector gave, if any.
  partner: { did: string; name: string | null } | null;
  // English only; the screens label each row from its type instead.
  summary: string;
}

export interface ApiActivityPage {
  /** How many rows match the filters, across every page. */
  count: number;
  /** The page served, from 1; a page past the end is served as the last. */
  page: number;
  page_size: number;
  items: ApiActivityRow[];
}

export interface ActivityFilters {
  types?: string[];
  publication?: number;
  since?: string;
  search?: string;
  /** The event types whose label on the page holds the search text (activityTypesNamedBy). */
  searchTypes?: string[];
}

// The figures over the rows the list holds (dataspace-activity/stats/), with
// the audit trail's field names so its stat cards read them as they are. No
// "most active" person: the Audit page shows no such card.
export interface ApiActivityStats {
  total_logs: number;
  today: number;
  last_7_days: number;
}

export interface ActivityArgs extends ActivityFilters {
  page?: number;
  pageSize?: number;
}

// ─── Event groups ───────────────────────────────────────────────────────────
// Every type the endpoint returns, by filter group.

export const ACTIVITY_GROUPS = {
  publications: [
    'DATASPACE_PUBLICATION_DRAFT_CREATED',
    'DATASPACE_PUBLICATION_SUBMITTED',
    'DATASPACE_PUBLICATION_DRAFT_DISCARDED',
    'DATASPACE_PUBLICATION_WITHDRAWN',
    'DATASPACE_PUBLICATION_REVOKED',
    'DATASPACE_PUBLICATION_REVOKE_DENIED',
    'DATASPACE_PUBLICATION_MANUAL_REVIEW_CHANGED',
  ],
  reviews: [
    'DATASPACE_PUBLICATION_TEAM_APPROVED',
    'DATASPACE_PUBLICATION_TEAM_CHANGES_REQUESTED',
    'DATASPACE_PUBLICATION_TEAM_REJECTED',
    'DATASPACE_PUBLICATION_TEAM_REVIEW_DENIED',
    'DATASPACE_PUBLICATION_APPROVED',
    'DATASPACE_PUBLICATION_CHANGES_REQUESTED',
    'DATASPACE_PUBLICATION_REJECTED',
    'DATASPACE_PUBLICATION_RULEBOOK_CHECKED',
    'DATASPACE_PUBLICATION_APPROVAL_DENIED',
  ],
  roles: [
    'DATASPACE_ROLE_GRANTED',
    'DATASPACE_ROLE_REVOKED',
    'DATASPACE_ROLE_CHANGE_DENIED',
  ],
  receivedRequests: [
    'DATASPACE_ACCESS_REQUEST_APPROVED',
    'DATASPACE_ACCESS_REQUEST_DECLINED',
    'DATASPACE_ACCESS_REQUEST_DECIDE_DENIED',
  ],
  sentRequests: [
    'DATASPACE_OUTGOING_REQUEST_DRAFTED',
    'DATASPACE_OUTGOING_REQUEST_EDITED',
    'DATASPACE_OUTGOING_REQUEST_DISCARDED',
    'DATASPACE_OUTGOING_REQUEST_SENT',
    'DATASPACE_OUTGOING_REQUEST_CANCELLED',
    'DATASPACE_OUTGOING_REQUEST_CLAIMED',
    'DATASPACE_OUTGOING_REQUEST_NEGOTIATING',
    'DATASPACE_OUTGOING_REQUEST_AGREEMENT_RECEIVED',
    'DATASPACE_OUTGOING_REQUEST_AGREEMENT_ACCEPTED',
    'DATASPACE_OUTGOING_REQUEST_AGREEMENT_REFUSED',
    'DATASPACE_OUTGOING_REQUEST_DECLINED',
    'DATASPACE_OUTGOING_REQUEST_TRANSFERRING',
    'DATASPACE_OUTGOING_REQUEST_RECEIVED',
    'DATASPACE_OUTGOING_REQUEST_FAILED',
    'DATASPACE_OUTGOING_REQUEST_EXPIRED',
    'DATASPACE_OUTGOING_REQUEST_DENIED',
  ],
  negotiations: [
    'NEGOTIATION_REQUESTED',
    'NEGOTIATION_AGREED',
    'NEGOTIATION_DECLINED',
    'POLICY_VIOLATION_OBSERVED',
    'ASSET_CATALOGUE_REGISTERED',
    'ASSET_CATALOGUE_WITHDRAWN',
  ],
  transfers: [
    'TRANSFER_STARTED',
    'TRANSFER_COMPLETED',
    'TRANSFER_FAILED',
    'TRANSFER_TERMINATED',
    'DATASPACE_TRANSFER_STARTED',
    'DATASPACE_TRANSFER_COMPLETED',
    'DATASPACE_TRANSFER_FAILED',
    'DATASPACE_TRANSFER_TERMINATED',
  ],
} as const satisfies Record<string, readonly string[]>;

export type ActivityGroup = keyof typeof ACTIVITY_GROUPS;

export const ACTIVITY_GROUP_KEYS = Object.keys(
  ACTIVITY_GROUPS
) as ActivityGroup[];

export const ACTIVITY_EVENT_TYPES: string[] = ACTIVITY_GROUP_KEYS.flatMap(
  (group) => [...ACTIVITY_GROUPS[group]]
);

export function activityGroupOf(type: string): ActivityGroup | undefined {
  return ACTIVITY_GROUP_KEYS.find((group) =>
    (ACTIVITY_GROUPS[group] as readonly string[]).includes(type)
  );
}

// No group, or every group, filters nothing.
export function typesForGroups(groups: ActivityGroup[]): string[] | undefined {
  const picked = ACTIVITY_GROUP_KEYS.filter((group) => groups.includes(group));
  if (picked.length === 0 || picked.length === ACTIVITY_GROUP_KEYS.length) {
    return undefined;
  }
  return picked.flatMap((group) => [...ACTIVITY_GROUPS[group]]);
}

// ─── Labels ─────────────────────────────────────────────────────────────────

export function activityLabelKey(type: string): string {
  return `dataspace.audit.events.${type}`;
}

// "DATASPACE_PUBLICATION_FOO_BAR" reads "Publication foo bar".
export function readableActivityType(type: string): string {
  const words = type
    .replace(/^DATASPACE_/, '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .join(' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : type;
}

export type ActivityTone = 'positive' | 'negative' | 'neutral';

const NEGATIVE_ENDINGS = [
  '_DENIED',
  '_FAILED',
  '_REJECTED',
  '_DECLINED',
  '_REVOKED',
  '_REFUSED',
  '_TERMINATED',
  '_EXPIRED',
  '_CANCELLED',
  '_WITHDRAWN',
  '_DISCARDED',
  'POLICY_VIOLATION_OBSERVED',
];
const POSITIVE_ENDINGS = [
  '_APPROVED',
  '_COMPLETED',
  '_AGREED',
  '_ACCEPTED',
  '_RECEIVED',
  '_GRANTED',
];

export function activityTone(type: string): ActivityTone {
  // A role taken away is not a failure.
  if (type === 'DATASPACE_ROLE_REVOKED') return 'neutral';
  if (type === 'DATASPACE_OUTGOING_REQUEST_AGREEMENT_RECEIVED') {
    return 'neutral';
  }
  if (NEGATIVE_ENDINGS.some((ending) => type.endsWith(ending))) {
    return 'negative';
  }
  if (POSITIVE_ENDINGS.some((ending) => type.endsWith(ending))) {
    return 'positive';
  }
  return 'neutral';
}

// ─── Actor and resource ─────────────────────────────────────────────────────

export type ActivityActor =
  | { kind: 'person'; name: string }
  | { kind: 'unknownPerson' }
  | { kind: 'connector' }
  | { kind: 'system' };

export function activityActor(row: ApiActivityRow): ActivityActor {
  if (row.actor.type === 'connector') return { kind: 'connector' };
  if (row.actor.type === 'system') return { kind: 'system' };
  const name = row.actor.display_name?.trim();
  return name ? { kind: 'person', name } : { kind: 'unknownPerson' };
}

export type ActivityResource =
  | { kind: 'publication'; name: string; href?: string }
  | { kind: 'deletedPublication' }
  | { kind: 'sentRequest'; href?: string }
  | { kind: 'none' };

export function activityResource(row: ApiActivityRow): ActivityResource {
  const { resource } = row;
  if (resource.type === 'dataspace_outgoing_request') {
    // A discarded draft no longer exists, so there is nothing to open.
    return row.type === 'DATASPACE_OUTGOING_REQUEST_DISCARDED'
      ? { kind: 'sentRequest' }
      : {
          kind: 'sentRequest',
          href: `/dataspace/my-requests/${encodeURIComponent(resource.id)}`,
        };
  }
  if (resource.type === 'user') return { kind: 'none' };
  if (resource.product_name) {
    return {
      kind: 'publication',
      name: resource.product_name,
      href:
        resource.publication_id !== null
          ? `/dataspace/publications/${resource.publication_id}`
          : undefined,
    };
  }
  return resource.type === 'dataspace_publication'
    ? { kind: 'deletedPublication' }
    : { kind: 'none' };
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

export function activityLabel(type: string, t: Translate): string {
  return t(activityLabelKey(type), {
    defaultValue: readableActivityType(type),
  });
}

// The partner as the page names it: its organization's name, or its DID when
// its connector gave none. Undefined on a row about no partner.
export function activityPartnerName(row: ApiActivityRow): string | undefined {
  const partner = row.partner;
  if (!partner) return undefined;
  return partner.name?.trim() || partner.did || undefined;
}

// The row as a sentence, as the audit trail words its events: who did what to
// which data product ("Nadia Haddad approved "Measles weekly" in organization
// review."). Undefined for a type the page has no words for.
export function activitySentence(
  row: ApiActivityRow,
  t: Translate
): string | undefined {
  if (!ACTIVITY_EVENT_TYPES.includes(row.type)) return undefined;
  const actor = activityActor(row);
  const resource = activityResource(row);
  const subject =
    resource.kind === 'publication'
      ? t('dataspace.audit.subjects.named', { name: resource.name })
      : resource.kind === 'deletedPublication'
        ? t('dataspace.audit.subjects.deletedPublication')
        : t('dataspace.audit.subjects.dataProduct');
  const partner = activityPartnerName(row);
  return t(`dataspace.audit.sentences.${row.type}`, {
    actor:
      actor.kind === 'person'
        ? actor.name
        : t(`dataspace.audit.sentenceActors.${actor.kind}`),
    subject,
    partner: partner ?? t('dataspace.audit.partners.unknown'),
    partnerStart: partner ?? t('dataspace.audit.partners.unknownStart'),
  });
}

export function toActivityFeedItems(
  rows: ApiActivityRow[],
  t: Translate
): ActivityFeedItem[] {
  return rows.map((row) => {
    const actor = activityActor(row);
    const resource = activityResource(row);
    return {
      id: row.id,
      event_type: row.type,
      timestamp: row.time,
      user_name:
        actor.kind === 'person'
          ? actor.name
          : t(`dataspace.audit.actors.${actor.kind}`),
      resource_name:
        resource.kind === 'publication'
          ? resource.name
          : resource.kind === 'none'
            ? undefined
            : t(`dataspace.audit.resources.${resource.kind}`),
      resource_href: 'href' in resource ? resource.href : undefined,
      description: activitySentence(row, t),
    };
  });
}

// The event types the search text names by the words the page shows: their
// label, or their group's name, in the viewer's language. The backend only
// knows the codes, so it is sent these too.
export function activityTypesNamedBy(search: string, t: Translate): string[] {
  const words = namingWords(search);
  if (words.length === 0) return [];
  return ACTIVITY_EVENT_TYPES.filter((type) => {
    const group = activityGroupOf(type);
    return (
      labelHasWords(activityLabel(type, t), words) ||
      (group !== undefined &&
        labelHasWords(t(`dataspace.audit.groups.${group}`), words))
    );
  });
}

// A refusal reads as the backend's reason; anything else as a load failure.
export function activityErrorKey(error: unknown): string {
  const { kind, serverMessage } = classifyReviewError(error);
  if (kind === 'forbidden') {
    return (
      reasonKeyFor(serverMessage) ?? 'dataspace.review.reasons.noPermission'
    );
  }
  if (kind === 'network') return 'dataspace.audit.errors.network';
  return 'dataspace.audit.errors.loadFailed';
}

// ─── Paging ─────────────────────────────────────────────────────────────────

// What a list is filtered by, without its page: a change starts again from page 1.
export function activityFilterKey(filters: ActivityFilters): string {
  return JSON.stringify({
    types: filters.types ? [...filters.types].sort() : null,
    publication: filters.publication ?? null,
    since: filters.since ?? null,
    search: filters.search?.trim() || null,
    searchTypes: filters.searchTypes ? [...filters.searchTypes].sort() : null,
  });
}

export function activityQueryString(args: ActivityArgs): string {
  const params = new URLSearchParams();
  for (const type of args.types ?? []) params.append('type', type);
  if (args.publication !== undefined) {
    params.set('publication', String(args.publication));
  }
  if (args.since) params.set('since', args.since);
  const search = args.search?.trim();
  if (search) {
    params.set('search', search);
    for (const type of args.searchTypes ?? []) {
      params.append('search_type', type);
    }
  }
  if (args.page) params.set('page', String(args.page));
  if (args.pageSize) params.set('page_size', String(args.pageSize));
  return params.toString();
}

// ─── Date filter ────────────────────────────────────────────────────────────

export const ACTIVITY_PERIODS = ['all', '7d', '30d', '90d'] as const;
export type ActivityPeriod = (typeof ACTIVITY_PERIODS)[number];

export function isActivityPeriod(value: unknown): value is ActivityPeriod {
  return (
    typeof value === 'string' &&
    (ACTIVITY_PERIODS as readonly string[]).includes(value)
  );
}

const PERIOD_DAYS: Record<Exclude<ActivityPeriod, 'all'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

export function sinceForPeriod(
  period: ActivityPeriod,
  now: Date = new Date()
): string | undefined {
  if (period === 'all') return undefined;
  const since = new Date(now.getTime() - PERIOD_DAYS[period] * 86_400_000);
  return since.toISOString();
}
