// The Overview's counts (SPEED-1471), kept free of React so they can be tested
// on their own. Each count is taken with the very filter its list applies, and
// links to that list with the filter in the address, so the number on the card
// is the number of rows the list then shows.
import type { ApiOutgoingRequest, ApiTransferState } from './dataspace-api';
import type { SharedPublication } from './interface';
import {
  matchesFilter as matchesOutgoingFilter,
  type OutgoingRequestFilter,
} from './outgoing-requests';
import {
  matchesPublicationFilter,
  type PublicationFilter,
} from './publications';

// The publication statuses the Overview counts, in the order it shows them.
export const OVERVIEW_PUBLICATION_FILTERS = [
  'live',
  'pending',
  'changes_requested',
  'draft',
  'rejected',
  'revoked',
] as const satisfies readonly Exclude<PublicationFilter, 'all'>[];

export type OverviewPublicationFilter =
  (typeof OVERVIEW_PUBLICATION_FILTERS)[number];

export function countPublications(
  publications: Pick<SharedPublication, 'status'>[],
  filter: PublicationFilter
): number {
  return publications.filter((p) => matchesPublicationFilter(p, filter)).length;
}

export function countOutgoingRequests(
  requests: Pick<ApiOutgoingRequest, 'status'>[],
  filter: OutgoingRequestFilter
): number {
  return requests.filter((r) => matchesOutgoingFilter(r.status, filter)).length;
}

// The last week's transfers, counted and listed with the same period.
export const RECENT_TRANSFERS_PERIOD = '7d';

export const overviewLinks = {
  publications: (filter: PublicationFilter) =>
    `/dataspace/publications?status=${filter}`,
  publication: (id: number) => `/dataspace/publications/${id}`,
  myRequests: (filter: OutgoingRequestFilter) =>
    `/dataspace/my-requests?status=${filter}`,
  myRequest: (id: string) => `/dataspace/my-requests/${id}`,
  pendingReceivedRequests: '/dataspace/requests-received?status=pending',
  recentTransfers: (state: ApiTransferState) =>
    `/dataspace/transfers?state=${state}&period=${RECENT_TRANSFERS_PERIOD}`,
  teamReviews: '/dataspace/team-approvals',
  organizationReviews: '/dataspace/approvals',
  activity: '/dataspace/audit',
} as const;

// The newest live publications first, by when they went live.
export function latestLive(
  publications: SharedPublication[],
  limit = 3
): SharedPublication[] {
  return publications
    .filter((p) => matchesPublicationFilter(p, 'live'))
    .sort((a, b) =>
      (b.approvedAt ?? b.createdAt).localeCompare(a.approvedAt ?? a.createdAt)
    )
    .slice(0, limit);
}
