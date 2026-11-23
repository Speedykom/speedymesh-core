// Pure rules for the requests the tenant sends to outside participants
// (SPEED-1470): what each status means in plain words, which steps a person
// may take, and how a refused call reads. Kept free of React so
// independent consumers can run them directly.
//
// Who does what (ADR 2026-09-24 §2): a dataspace_user drafts, edits and
// discards their own drafts; a dataspace_manager sends a draft, accepts or
// refuses the agreement the connector negotiated, and can cancel until the
// data is on its way. The two roles are additive, so one person may hold both.
import type {
  ApiOutgoingRequest,
  ApiOutgoingRequestStatus,
} from './dataspace-api';
import {
  classifyReviewError,
  reasonKeyFor as reviewReasonKeyFor,
  type ReviewErrorKind,
} from './review-errors';

export const OUTGOING_REQUEST_STATUSES: ApiOutgoingRequestStatus[] = [
  'draft',
  'sent',
  'claimed',
  'negotiating',
  'agreement_pending',
  'accepted',
  'transferring',
  'received',
  'declined',
  'refused',
  'expired',
  'failed',
  'cancelled',
];

// Cancelling is possible until the request has ended, including one stuck in
// transferring (backend CANCELLABLE).
const CANCELLABLE = new Set<ApiOutgoingRequestStatus>([
  'sent',
  'claimed',
  'negotiating',
  'agreement_pending',
  'accepted',
  'transferring',
]);

// What a status means, in the words of the person reading it. Only the
// agreement waiting for acceptance reads differently by role: it is the
// manager's to accept, and everyone else is waiting on a manager.
export function statusExplanationKey(
  status: ApiOutgoingRequestStatus,
  isManager: boolean
): string {
  if (status === 'agreement_pending') {
    return isManager
      ? 'dataspace.outgoingRequests.explain.agreementPendingManager'
      : 'dataspace.outgoingRequests.explain.agreementPendingOthers';
  }
  return `dataspace.outgoingRequests.explain.${STATUS_KEY[status] ?? 'unknown'}`;
}

const STATUS_KEY: Record<ApiOutgoingRequestStatus, string> = {
  draft: 'draft',
  sent: 'sent',
  claimed: 'claimed',
  negotiating: 'negotiating',
  agreement_pending: 'agreementPending',
  accepted: 'accepted',
  transferring: 'transferring',
  received: 'received',
  declined: 'declined',
  refused: 'refused',
  expired: 'expired',
  failed: 'failed',
  cancelled: 'cancelled',
};

// Every explanation key, for the test that checks both locales.
export const STATUS_EXPLANATION_KEYS = Array.from(
  new Set([
    ...OUTGOING_REQUEST_STATUSES.flatMap((status) => [
      statusExplanationKey(status, true),
      statusExplanationKey(status, false),
    ]),
    statusExplanationKey('brand_new' as ApiOutgoingRequestStatus, false),
  ])
);

export interface OutgoingRequestViewer {
  isUser: boolean;
  isManager: boolean;
  // Undefined until /myrealmrole/ answers; an unknown viewer owns nothing.
  userId: string | undefined;
}

export interface OutgoingRequestActions {
  edit: boolean;
  discard: boolean;
  send: boolean;
  accept: boolean;
  refuse: boolean;
  cancel: boolean;
}

// The steps this viewer may take on this request now. The backend checks the
// same rules; hiding what it would refuse keeps the screen honest.
export function outgoingRequestActions(
  request: Pick<ApiOutgoingRequest, 'status' | 'drafted_by_keycloak_id'>,
  viewer: OutgoingRequestViewer
): OutgoingRequestActions {
  const isDraft = request.status === 'draft';
  const ownDraft =
    isDraft &&
    viewer.userId !== undefined &&
    request.drafted_by_keycloak_id === viewer.userId;
  const waitingForAcceptance = request.status === 'agreement_pending';
  return {
    edit: viewer.isUser && ownDraft,
    discard: viewer.isUser && ownDraft,
    send: viewer.isManager && isDraft,
    accept: viewer.isManager && waitingForAcceptance,
    refuse: viewer.isManager && waitingForAcceptance,
    cancel: viewer.isManager && CANCELLABLE.has(request.status),
  };
}

// The list's status filter, by what the reader cares about rather than by
// every step of the exchange.
export type OutgoingRequestFilter =
  | 'all'
  | 'draft'
  | 'in_progress'
  | 'agreement_pending'
  | 'received'
  | 'ended';

export const OUTGOING_REQUEST_FILTERS: OutgoingRequestFilter[] = [
  'all',
  'draft',
  'in_progress',
  'agreement_pending',
  'received',
  'ended',
];

const IN_PROGRESS = new Set<ApiOutgoingRequestStatus>([
  'sent',
  'claimed',
  'negotiating',
  'accepted',
  'transferring',
]);

const ENDED = new Set<ApiOutgoingRequestStatus>([
  'declined',
  'refused',
  'expired',
  'failed',
  'cancelled',
]);

export function matchesFilter(
  status: ApiOutgoingRequestStatus,
  filter: OutgoingRequestFilter
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'in_progress':
      return IN_PROGRESS.has(status);
    case 'ended':
      return ENDED.has(status);
    default:
      return status === filter;
  }
}

export function isOutgoingRequestFilter(
  value: unknown
): value is OutgoingRequestFilter {
  return (
    typeof value === 'string' &&
    (OUTGOING_REQUEST_FILTERS as string[]).includes(value)
  );
}

// Still on its way somewhere: neither a draft nor ended.
export function isOpenRequest(status: ApiOutgoingRequestStatus): boolean {
  return status !== 'draft' && status !== 'received' && !ENDED.has(status);
}

// The formats the backend accepts, checked before sending so a typo is
// pointed at right away (outgoing_serializers.py). The backend still decides.
const DID = /^did:[a-z0-9]+:\S+$/;
const URN = /^urn:[A-Za-z0-9][A-Za-z0-9-]{0,31}:\S+$/;
const UUID =
  /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

export function isPublisherDid(value: string): boolean {
  return DID.test(value);
}

export function isAssetId(value: string): boolean {
  return URN.test(value) || UUID.test(value);
}

export const PURPOSE_MAX_LENGTH = 500;
export const NOTE_MAX_LENGTH = 2000;
export const REASON_MAX_LENGTH = 2000;

// ─── Refused calls ──────────────────────────────────────────────────────────
// Read with the review screens' classifier (review-errors.ts, SPEED-1297), so a
// status code reads the same way on every dataspace screen and the sentences
// both sets of endpoints share keep one translation. What this adds is what
// the outgoing-request endpoints send (outgoing_views.py):
//   400  a bad body, as DRF field errors ({"publisher_did": ["…"]}), or
//        {"non_field_errors": ["…"]} for an edit that changes nothing
//   401  the caller could not be resolved
//   403  no role for it, not a member of the team, or the organization does
//        not take part in the dataspace
//   404  not there, another tenant's, or another person's draft
//   409  the request is no longer in a status that allows the step, or the
//        caller's organization is ambiguous
// Anything that never got an answer is a network failure; no step is applied
// optimistically, so a retry is safe. A 5xx is kept apart: the server got the
// request and may have carried the step out before failing, so the screen
// shows the request as it now stands instead of offering a blind retry.

export type OutgoingErrorKind = ReviewErrorKind;

export interface OutgoingError {
  kind: OutgoingErrorKind;
  // Per-field translation keys from a 400, keyed by the request field.
  fieldErrors: Record<string, string>;
  // The translated sentence for what the backend said, when it is known.
  reasonKey?: string;
}

// The sentences only the outgoing-request endpoints send. The ones they share
// with the review endpoints (no permission, not a manager, the organization
// and its dataspace access) are translated by review-errors.ts.
const OUTGOING_REASON_KEYS: Record<string, string> = {
  'You need the dataspace_user role.':
    'dataspace.outgoingRequests.reasons.notUser',
  'You need the dataspace_user or dataspace_manager role.':
    'dataspace.outgoingRequests.reasons.noDataspaceRole',
  'You are not a member of that team.':
    'dataspace.outgoingRequests.reasons.notTeamMember',
  'You belong to more than one organization; a publication cannot be drafted for an ambiguous tenant.':
    'dataspace.outgoingRequests.reasons.severalOrganizations',
  'More than one tenant is linked to your organization; the tenant cannot be determined.':
    'dataspace.outgoingRequests.reasons.severalOrganizations',
  'Request not found.': 'dataspace.outgoingRequests.reasons.notFound',
  'The request is not in a status that allows this, or it has just changed.':
    'dataspace.outgoingRequests.reasons.statusChanged',
  'Give at least one field to change.':
    'dataspace.outgoingRequests.reasons.nothingToChange',
};

// The backend answers in English only. A sentence missing from both maps falls
// back to the generic wording for its kind, never to the raw text.
export function reasonKeyFor(message: string | undefined): string | undefined {
  if (!message) return undefined;
  return OUTGOING_REASON_KEYS[message.trim()] ?? reviewReasonKeyFor(message);
}

// Field messages from the serializers. A length limit carries its number, so
// it is matched by shape.
const BACKEND_FIELD_KEYS: Record<string, string> = {
  'This field is required.': 'dataspace.outgoingRequests.fieldErrors.required',
  'This field may not be blank.':
    'dataspace.outgoingRequests.fieldErrors.required',
  "A DID looks like 'did:method:identifier'.":
    'dataspace.outgoingRequests.fieldErrors.publisherDid',
  'Give the asset as a URN or a UUID.':
    'dataspace.outgoingRequests.fieldErrors.assetId',
  'This field is not accepted.':
    'dataspace.outgoingRequests.fieldErrors.notAccepted',
};

const TOO_LONG = /^Ensure this field has no more than \d+ characters\.$/;

export function fieldReasonKeyFor(message: string): string {
  const trimmed = message.trim();
  if (TOO_LONG.test(trimmed)) {
    return 'dataspace.outgoingRequests.fieldErrors.tooLong';
  }
  return (
    BACKEND_FIELD_KEYS[trimmed] ??
    'dataspace.outgoingRequests.fieldErrors.invalid'
  );
}

export function classifyOutgoingError(error: unknown): OutgoingError {
  const base = classifyReviewError(error);
  const status =
    typeof error === 'object' && error !== null
      ? (error as { status?: unknown }).status
      : undefined;

  // A caller who could not be resolved has no standing for the step, which
  // reads like a missing role.
  if (status === 401) {
    return {
      kind: 'forbidden',
      fieldErrors: {},
      reasonKey: reasonKeyFor(base.serverMessage),
    };
  }

  if (status === 400) {
    const { non_field_errors: nonField, ...fields } = base.fieldErrors;
    if (Object.keys(fields).length > 0) {
      return {
        kind: 'fields',
        fieldErrors: Object.fromEntries(
          Object.entries(fields).map(([field, message]) => [
            field,
            fieldReasonKeyFor(message),
          ])
        ),
        reasonKey: reasonKeyFor(nonField ?? base.serverMessage),
      };
    }
    // No field to point at, and nothing here goes stale on a 400: the
    // review stage's reading of it as a moved-on row does not apply.
    return {
      kind: 'unknown',
      fieldErrors: {},
      reasonKey: reasonKeyFor(nonField ?? base.serverMessage),
    };
  }

  return {
    kind: base.kind,
    fieldErrors: {},
    reasonKey: reasonKeyFor(base.serverMessage),
  };
}

// The sentence a screen shows for a refused call: the backend's own reason
// when it is one we know, else the screen's generic wording for that kind.
export function outgoingErrorMessageKey(error: OutgoingError): string {
  if (error.reasonKey) return error.reasonKey;
  return `dataspace.outgoingRequests.errors.${error.kind}`;
}

// Whether the request should be fetched again after a refused step: it moved
// on, it is gone, or the server failed after receiving it. A field error, a
// missing role or a lost connection leaves it as it was.
export function shouldRefreshAfterError(error: OutgoingError): boolean {
  return (
    error.kind === 'gone' ||
    error.kind === 'conflict' ||
    error.kind === 'server'
  );
}

// ─── What the connector reported ────────────────────────────────────────────
// A request that ended in the connector's hands carries a code and a reason in
// the connector's words (English only). The codes the platform itself writes
// have a translated sentence; for any other code the screen says the connector
// reported something it has no description for, and shows the connector's
// words as its own, labelled as such.
const CONNECTOR_CODE_KEYS: Record<string, string> = {
  DECLINED_BY_OUTSIDE_ENGINE:
    'dataspace.outgoingRequests.connectorCodes.declinedByOutsideEngine',
  CONNECTOR_TIMEOUT:
    'dataspace.outgoingRequests.connectorCodes.connectorTimeout',
  AGREEMENT_EXPIRED:
    'dataspace.outgoingRequests.connectorCodes.agreementExpired',
};

export interface RequestErrorNotice {
  headingKey: string;
  messageKey: string;
  code: string;
  // The connector's own words, shown labelled; empty when there are none to
  // show.
  details: string;
}

export function requestErrorNotice(
  request: Pick<ApiOutgoingRequest, 'status' | 'error'>
): RequestErrorNotice | null {
  const { error } = request;
  if (!error) return null;
  const known = CONNECTOR_CODE_KEYS[error.code];
  return {
    headingKey:
      request.status === 'declined'
        ? 'dataspace.outgoingRequests.detail.declinedHeading'
        : 'dataspace.outgoingRequests.detail.errorHeading',
    messageKey:
      known ?? 'dataspace.outgoingRequests.connectorCodes.unknownCode',
    code: error.code,
    // A known failure code is told in our words, so the connector's English
    // sentence for it is left out. A decline's reason is the publisher's own
    // answer, and an unknown code has no sentence of ours: both show it.
    details:
      known && request.status !== 'declined' ? '' : (error.reason ?? '').trim(),
  };
}

// Every key the maps can produce, for the test that checks both locales.
export const BACKEND_TRANSLATION_KEYS = Array.from(
  new Set([
    ...Object.values(OUTGOING_REASON_KEYS),
    ...Object.values(BACKEND_FIELD_KEYS),
    ...Object.values(CONNECTOR_CODE_KEYS),
    'dataspace.outgoingRequests.fieldErrors.tooLong',
    'dataspace.outgoingRequests.fieldErrors.invalid',
    'dataspace.outgoingRequests.connectorCodes.unknownCode',
    'dataspace.outgoingRequests.detail.declinedHeading',
    'dataspace.outgoingRequests.detail.errorHeading',
    ...(
      [
        'fields',
        'forbidden',
        'gone',
        'conflict',
        'network',
        'server',
        'unknown',
      ] as OutgoingErrorKind[]
    ).map((kind) => outgoingErrorMessageKey({ kind, fieldErrors: {} })),
  ])
);

// A size in the units people read, in their language: "1.4 MB" in English,
// "1,4 Mo" in French. Exact bytes stay next to it on the receipt, since the
// digest is checked against those.
const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'];

export function formatBytes(bytes: number, locale: string): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: BYTE_UNITS[unit],
    // The short form of a plain byte is "byte" in English, so bytes are
    // spelled out ("512 bytes", "512 octets"); the larger units stay short.
    unitDisplay: unit === 0 ? 'long' : 'short',
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
}
