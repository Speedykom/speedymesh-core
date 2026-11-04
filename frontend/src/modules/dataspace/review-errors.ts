// How a refused review decision reads to the reviewer. Pure, so the mapping
// from status code to outcome can be tested without rendering anything.
//
// The two decide endpoints refuse with (backend/dataspace_approval/views.py),
// and the two history lists with a 400 for an unknown status filter:
//   400  a bad body, as DRF field errors ({"reason": ["…"]}); at the
//        organization stage also {"error": "…"} when the publication is no
//        longer pending or was decided meanwhile, which is a stale state
//        rather than a field to fix
//   403  no role for it, or the reviewer drafted it / made its team decision
//   404  not there, or not the caller's to see
//   409  stale state at the team stage, or an ambiguous organization
// Anything that never got an answer is a network failure the reviewer can
// retry. A 5xx is kept apart: the server got the request and may have
// recorded the decision before failing, so a retry first reloads the queue
// and only sends again if the publication is still waiting.

export type ReviewErrorKind =
  | 'fields'
  | 'forbidden'
  | 'gone'
  | 'conflict'
  | 'network'
  | 'server'
  | 'unknown';

export interface ReviewError {
  kind: ReviewErrorKind;
  // Per-field messages from a 400, keyed by the request field.
  fieldErrors: Record<string, string>;
  // The backend's own sentence, when it sent one.
  serverMessage?: string;
}

const NETWORK_STATUSES = new Set(['FETCH_ERROR', 'TIMEOUT_ERROR']);

function asMessage(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const parts = value.filter((v): v is string => typeof v === 'string');
    return parts.length > 0 ? parts.join(' ') : undefined;
  }
  return undefined;
}

function errorMessageOf(data: unknown): string | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const body = data as Record<string, unknown>;
  return asMessage(body.error) ?? asMessage(body.detail);
}

function fieldErrorsOf(data: unknown): Record<string, string> {
  if (typeof data !== 'object' || data === null) return {};
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (key === 'error' || key === 'detail') continue;
    const message = asMessage(value);
    if (message) fields[key] = message;
  }
  return fields;
}

export function classifyReviewError(error: unknown): ReviewError {
  if (typeof error !== 'object' || error === null) {
    return { kind: 'unknown', fieldErrors: {} };
  }
  const { status, data, originalStatus } = error as {
    status?: unknown;
    data?: unknown;
    originalStatus?: unknown;
  };
  const serverMessage = errorMessageOf(data);

  if (typeof status === 'string') {
    if (NETWORK_STATUSES.has(status)) {
      return { kind: 'network', fieldErrors: {} };
    }
    // nginx's own 5xx page is HTML: fetchBaseQuery reports PARSING_ERROR and
    // keeps the real code in originalStatus.
    if (
      status === 'PARSING_ERROR' &&
      typeof originalStatus === 'number' &&
      originalStatus >= 500
    ) {
      return { kind: 'server', fieldErrors: {} };
    }
    return { kind: 'unknown', fieldErrors: {} };
  }

  switch (status) {
    case 400: {
      const fieldErrors = fieldErrorsOf(data);
      if (Object.keys(fieldErrors).length > 0) {
        return { kind: 'fields', fieldErrors, serverMessage };
      }
      // No field to point at: the publication moved on under the reviewer.
      return { kind: 'conflict', fieldErrors: {}, serverMessage };
    }
    case 403:
      return { kind: 'forbidden', fieldErrors: {}, serverMessage };
    case 404:
      return { kind: 'gone', fieldErrors: {}, serverMessage };
    case 409:
      return { kind: 'conflict', fieldErrors: {}, serverMessage };
    default:
      if (typeof status === 'number' && status >= 500) {
        return { kind: 'server', fieldErrors: {} };
      }
      return { kind: 'unknown', fieldErrors: {}, serverMessage };
  }
}

// Whether the queues should be fetched again after a decide call: after a
// recorded decision, after a refusal that says the row is out of date, and
// after a 5xx, which may have recorded the decision before failing. A field
// error, a missing role or a lost connection leaves the row as it was.
export function shouldRefreshAfterDecision(error: unknown): boolean {
  if (!error) return true;
  const { kind } = classifyReviewError(error);
  return kind === 'gone' || kind === 'conflict' || kind === 'server';
}

// The backend answers in English only. Each sentence the review endpoints can
// send (backend/dataspace_approval/views.py and serializers.py, plus the
// permission middleware's own refusal) maps to a translated one here, so a
// French screen never shows an English sentence. A sentence missing from this
// list falls back to the screen's own generic wording, never to the raw text.
const BACKEND_REASON_KEYS: Record<string, string> = {
  'You do not have permission to perform this action.':
    'dataspace.review.reasons.noPermission',
  'Authentication credentials were not provided.':
    'dataspace.review.reasons.noPermission',
  'You do not hold the dataspace_user role for any tenant.':
    'dataspace.review.reasons.notDataspaceUser',
  'You do not hold the dataspace_manager role for any tenant.':
    'dataspace.review.reasons.notManager',
  'You do not hold the dataspace_manager role for this tenant.':
    'dataspace.review.reasons.notManager',
  'You cannot approve or reject a publication you drafted.':
    'dataspace.review.reasons.ownPublication',
  'You cannot review a publication you drafted.':
    'dataspace.review.reasons.ownPublication',
  'You cannot approve or reject a publication whose team review you decided.':
    'dataspace.review.reasons.madeTeamDecision',
  'Your organization could not be resolved.':
    'dataspace.review.reasons.organizationUnresolved',
  'You do not belong to an organization.':
    'dataspace.review.reasons.noOrganization',
  'You belong to more than one organization; a team review cannot be attributed to an ambiguous tenant.':
    'dataspace.review.reasons.severalOrganizations',
  'Your organization is not provisioned as a sovereign tenant.':
    'dataspace.review.reasons.notTenant',
  'Publication not found.': 'dataspace.review.reasons.notFound',
  'Publication is no longer pending approval at this revision.':
    'dataspace.review.reasons.changedWhileReviewing',
  'Publication is no longer pending team review at this revision.':
    'dataspace.review.reasons.changedWhileReviewing',
  'Publication has been revoked.': 'dataspace.review.reasons.revoked',
  'The rulebook check did not confirm that the publication may go live.':
    'dataspace.review.reasons.rulebookRefused',
  'Your organization has not joined the dataspace.':
    'dataspace.review.reasons.notJoined',
  "Your organization's dataspace access is suspended.":
    'dataspace.review.reasons.suspended',
  'Publication is not pending approval.':
    'dataspace.review.reasons.noLongerPending',
  'Publication is not pending team review.':
    'dataspace.review.reasons.noLongerPending',
  'Publication has already been decided.':
    'dataspace.review.reasons.alreadyDecided',
  'A reason is required when rejecting a publication.':
    'dataspace.review.reasons.reasonRequired',
  'A reason is required when asking for changes or rejecting a publication.':
    'dataspace.review.reasons.reasonRequired',
  'A team review carries only a decision, a reason, a comment and the revision; it cannot change the publication.':
    'dataspace.review.reasons.onlyDecisionFields',
  'Unknown status filter.': 'dataspace.review.reasons.unknownStatusFilter',
  'Unable to resolve current user.': 'dataspace.review.reasons.userUnresolved',
};

export function reasonKeyFor(message: string | undefined): string | undefined {
  return message ? BACKEND_REASON_KEYS[message.trim()] : undefined;
}

// Every key the map can produce, for the test that checks both locales.
export const BACKEND_REASON_TRANSLATION_KEYS = Array.from(
  new Set(Object.values(BACKEND_REASON_KEYS))
);
