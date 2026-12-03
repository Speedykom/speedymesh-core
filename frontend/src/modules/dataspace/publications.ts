// My shares (the publications list, detail and publish wizard): the rules the
// screens follow, kept free of React so they can be tested on their own.
import {
  classifyReviewError,
  reasonKeyFor as reviewReasonKeyFor,
  type ReviewErrorKind,
} from './review-errors';
import type { PublicationStatus, SharedPublication } from './interface';
import type { ApiPublicationStatus } from './dataspace-api';

// ─── Filters ────────────────────────────────────────────────────────────────

export type PublicationFilter =
  | 'all'
  | 'draft'
  | 'pending'
  | 'changes_requested'
  | 'live'
  | 'rejected'
  | 'refused'
  | 'revoked'
  | 'withdrawn';

export const PUBLICATION_FILTERS: PublicationFilter[] = [
  'all',
  'draft',
  'pending',
  'changes_requested',
  'live',
  'rejected',
  'refused',
  'revoked',
  'withdrawn',
];

const FILTER_STATUSES: Record<
  Exclude<PublicationFilter, 'all'>,
  PublicationStatus[]
> = {
  draft: ['DRAFT'],
  // Both review stages: the drafter waits either way.
  pending: ['PENDING_TEAM_REVIEW', 'PENDING_APPROVAL'],
  changes_requested: ['CHANGES_REQUESTED'],
  live: ['APPROVED'],
  rejected: ['REJECTED'],
  refused: ['DATASPACE_REFUSED'],
  revoked: ['REVOKED'],
  withdrawn: ['WITHDRAWN'],
};

export function isPublicationFilter(
  value: unknown
): value is PublicationFilter {
  return (
    typeof value === 'string' &&
    (PUBLICATION_FILTERS as string[]).includes(value)
  );
}

export function matchesPublicationFilter(
  publication: Pick<SharedPublication, 'status'>,
  filter: PublicationFilter
): boolean {
  return (
    filter === 'all' || FILTER_STATUSES[filter].includes(publication.status)
  );
}

// "Mine" compares user IDs, never names (ADR §4). An unknown viewer owns
// nothing.
export function isOwnPublication(
  publication: Pick<SharedPublication, 'draftedById'>,
  currentUserId: string | undefined
): boolean {
  return (
    !!currentUserId &&
    !!publication.draftedById &&
    publication.draftedById === currentUserId
  );
}

export function matchesPublicationSearch(
  publication: Pick<
    SharedPublication,
    'dataProductName' | 'assetId' | 'dataspaceId'
  >,
  search: string,
  dataspaceLabel: string
): boolean {
  const s = search.trim().toLowerCase();
  if (!s) return true;
  return (
    publication.dataProductName.toLowerCase().includes(s) ||
    publication.assetId.toLowerCase().includes(s) ||
    publication.dataspaceId.toLowerCase().includes(s) ||
    dataspaceLabel.toLowerCase().includes(s)
  );
}

// A positive integer from the address, or undefined.
export function publicationIdFromQuery(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return undefined;
  return Number(value);
}

// ─── Who may do what ────────────────────────────────────────────────────────
// Mirrors the backend (backend/dataspace_approval/views.py): drafting calls
// answer 404 to anyone but the drafter, and revoke and the manual-review
// switch are the dataspace manager's, on a live publication (ADR §2).

export interface PublicationViewer {
  isUser: boolean;
  isManager: boolean;
  currentUserId: string | undefined;
}

export interface PublicationActions {
  edit: boolean;
  submit: boolean;
  discard: boolean;
  withdraw: boolean;
  revoke: boolean;
  switchManualReview: boolean;
  // Draft a new publication of the same product, e.g. after a revoke.
  republish: boolean;
}

const EDITABLE = new Set<PublicationStatus>(['DRAFT', 'CHANGES_REQUESTED']);
const WITHDRAWABLE = new Set<PublicationStatus>([
  'PENDING_TEAM_REVIEW',
  'CHANGES_REQUESTED',
]);
// Ended, so the product is free for a new publication in that dataspace.
const REPUBLISHABLE = new Set<PublicationStatus>([
  'REJECTED',
  'REVOKED',
  'WITHDRAWN',
  'DATASPACE_REFUSED',
]);

export function publicationActions(
  publication: Pick<SharedPublication, 'status' | 'draftedById'>,
  viewer: PublicationViewer
): PublicationActions {
  const drafter =
    viewer.isUser && isOwnPublication(publication, viewer.currentUserId);
  const live = publication.status === 'APPROVED';
  return {
    edit: drafter && EDITABLE.has(publication.status),
    submit: drafter && EDITABLE.has(publication.status),
    discard: drafter && publication.status === 'DRAFT',
    withdraw: drafter && WITHDRAWABLE.has(publication.status),
    revoke: viewer.isManager && live,
    switchManualReview: viewer.isManager && live,
    republish: viewer.isUser && REPUBLISHABLE.has(publication.status),
  };
}

// The statuses that hold the product in a dataspace: a new draft of the same
// product there answers 409 until it ends (one open publication per product
// and dataspace).
const OPEN = new Set<ApiPublicationStatus>([
  'draft',
  'pending_team_review',
  'changes_requested',
  'pending_approval',
  'approved',
]);

export function isOpenPublicationStatus(status: ApiPublicationStatus): boolean {
  return OPEN.has(status);
}

// ─── Refused calls ──────────────────────────────────────────────────────────
// Built on the review screens' classifier, like the request screens. The
// backend answers in English only, so each sentence it can send maps to a
// translated one; a sentence missing here falls back to the screen's own
// wording, never to the raw text.

export interface PublicationError {
  kind: ReviewErrorKind;
  // Per-field translation keys from a 400, keyed by the request field.
  fieldErrors: Record<string, string>;
  reasonKey?: string;
}

const PUBLICATION_REASON_KEYS: Record<string, string> = {
  'Publication not found.': 'dataspace.myShares.reasons.notFound',
  'Data product not found.': 'dataspace.myShares.reasons.productNotFound',
  'A publication for this data product and dataspace is already a draft, under review or approved.':
    'dataspace.myShares.reasons.alreadyOpen',
  'Only a draft, or a publication with requested changes, can be edited.':
    'dataspace.myShares.reasons.notEditable',
  'Only a draft, or a publication with requested changes, can be submitted.':
    'dataspace.myShares.reasons.notSubmittable',
  'Only a draft can be discarded.': 'dataspace.myShares.reasons.notDiscardable',
  'Only a publication in team review, or with requested changes, can be withdrawn.':
    'dataspace.myShares.reasons.notWithdrawable',
  'Publication is not live.': 'dataspace.myShares.reasons.notLive',
  'Manual review can only be switched on a live publication.':
    'dataspace.myShares.reasons.notLive',
  'You hold neither the dataspace_user nor the dataspace_manager role.':
    'dataspace.myShares.reasons.noDataspaceRole',
  // Reading publications without either role (SPEED-2223).
  'You do not hold a dataspace role for any tenant.':
    'dataspace.myShares.reasons.noDataspaceRole',
  'Your organization has not joined the dataspace, so this publication cannot be revoked.':
    'dataspace.review.reasons.notJoined',
  "Your organization's dataspace access is suspended, so this publication cannot be revoked.":
    'dataspace.review.reasons.suspended',
};

export function publicationReasonKeyFor(
  message: string | undefined
): string | undefined {
  if (!message) return undefined;
  const trimmed = message.trim();
  if (PUBLICATION_REASON_KEYS[trimmed]) return PUBLICATION_REASON_KEYS[trimmed];
  // The access-type refusal names the product's type and the allowed ones.
  if (/^Data product access type '.*' cannot be published/.test(trimmed)) {
    return 'dataspace.myShares.reasons.accessTypeNotPublishable';
  }
  return reviewReasonKeyFor(trimmed);
}

const FIELD_KEYS: Record<string, string> = {
  'This dataspace is not one your organization is part of.':
    'dataspace.myShares.fieldErrors.unknownDataspace',
  'A reason is required when revoking a publication.':
    'dataspace.myShares.fieldErrors.reasonRequired',
  'Rule ids must be unique within one request.':
    'dataspace.myShares.fieldErrors.rules',
  'Add at least one rule before submitting the publication.':
    'dataspace.myShares.fieldErrors.noRules',
};

export function classifyPublicationError(error: unknown): PublicationError {
  const base = classifyReviewError(error);
  const status =
    typeof error === 'object' && error !== null
      ? (error as { status?: unknown }).status
      : undefined;

  if (status === 401) {
    return {
      kind: 'forbidden',
      fieldErrors: {},
      reasonKey: publicationReasonKeyFor(base.serverMessage),
    };
  }
  if (status === 400) {
    const fields = Object.entries(base.fieldErrors);
    if (fields.length > 0) {
      return {
        kind: 'fields',
        fieldErrors: Object.fromEntries(
          fields.map(([field, message]) => [
            field,
            FIELD_KEYS[message.trim()] ??
              'dataspace.myShares.fieldErrors.invalid',
          ])
        ),
      };
    }
    // A 400 with no field: a rule the backend refused as a whole (nested
    // errors), or an access type it won't publish.
    const reasonKey = publicationReasonKeyFor(base.serverMessage);
    return reasonKey
      ? { kind: 'unknown', fieldErrors: {}, reasonKey }
      : {
          kind: 'fields',
          fieldErrors: { rules: 'dataspace.myShares.fieldErrors.rules' },
        };
  }
  return {
    kind: base.kind,
    fieldErrors: {},
    reasonKey: publicationReasonKeyFor(base.serverMessage),
  };
}

// One sentence for the whole refusal: the backend's own reason when it gave
// one, then the first field's, then the kind's.
export function publicationErrorMessageKey(error: PublicationError): string {
  return (
    error.reasonKey ??
    Object.values(error.fieldErrors)[0] ??
    `dataspace.myShares.errors.${error.kind}`
  );
}

// It moved on, it is gone, or the server failed after receiving it.
export function shouldRefreshAfterPublicationError(
  error: PublicationError
): boolean {
  return (
    error.kind === 'gone' ||
    error.kind === 'conflict' ||
    error.kind === 'server'
  );
}

const ERROR_KINDS: ReviewErrorKind[] = [
  'fields',
  'forbidden',
  'gone',
  'conflict',
  'network',
  'server',
  'unknown',
];

// Every key these maps can produce, for the test that checks both locales.
export const PUBLICATION_TRANSLATION_KEYS = Array.from(
  new Set([
    ...Object.values(PUBLICATION_REASON_KEYS),
    ...Object.values(FIELD_KEYS),
    'dataspace.myShares.reasons.accessTypeNotPublishable',
    'dataspace.myShares.fieldErrors.invalid',
    ...ERROR_KINDS.map((kind) =>
      publicationErrorMessageKey({ kind, fieldErrors: {} })
    ),
  ])
);
