// Rules for the requests the tenant received and the transfers it made.
import type {
  ApiConstraint,
  ApiDecisionClause,
  ApiReceivedRequest,
  ApiReviewStatus,
  ApiTransferState,
} from './dataspace-api';
import type {
  ConstraintLeftOperand,
  ConstraintOperator,
  OdrlAction,
} from './interface';
import {
  CONSTRAINT_OPERAND_LABEL_KEYS,
  CONSTRAINT_OPERATOR_LABEL_KEYS,
  describeConstraint,
  ODRL_ACTION_LABEL_KEYS,
} from './policy-utils';
import {
  classifyReviewError,
  reasonKeyFor as reviewReasonKeyFor,
  type ReviewErrorKind,
} from './review-errors';

type T = (key: string, options?: Record<string, unknown>) => string;

// ─── Where a received request stands ────────────────────────────────────────

export type ReceivedRequestState =
  | 'negotiating'
  | 'agreed'
  | 'awaiting_review'
  | 'approved'
  | 'declined'
  | 'declined_by_policy';

export const RECEIVED_REQUEST_STATES: ReceivedRequestState[] = [
  'negotiating',
  'agreed',
  'awaiting_review',
  'approved',
  'declined',
  'declined_by_policy',
];

// The policy engine's decline is final, so it wins over the review status.
export function receivedRequestState(
  request: Pick<ApiReceivedRequest, 'engine_outcome' | 'review_status'>
): ReceivedRequestState {
  if (request.engine_outcome === 'declined') return 'declined_by_policy';
  switch (request.review_status) {
    case 'pending':
      return 'awaiting_review';
    case 'approved':
      return 'approved';
    case 'declined':
      return 'declined';
    default:
      return request.engine_outcome === 'agreed' ? 'agreed' : 'negotiating';
  }
}

// Only a manager decides, and only a pending request the engine did not decline.
export function canDecide(
  request: Pick<ApiReceivedRequest, 'engine_outcome' | 'review_status'>,
  isManager: boolean
): boolean {
  return (
    isManager &&
    request.review_status === 'pending' &&
    request.engine_outcome !== 'declined'
  );
}

// ─── The list's review filter ───────────────────────────────────────────────

export type ReviewFilter = 'all' | ApiReviewStatus;

export const REVIEW_FILTERS: ReviewFilter[] = [
  'all',
  'pending',
  'approved',
  'declined',
  'not_required',
];

export function isReviewFilter(value: unknown): value is ReviewFilter {
  return (
    typeof value === 'string' && (REVIEW_FILTERS as string[]).includes(value)
  );
}

// A positive whole number from the address, or undefined.
export function idFromQuery(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

// ─── The decision record ────────────────────────────────────────────────────

// The local name of an ODRL term.
function term(value: unknown): string {
  if (typeof value === 'object' && value !== null) {
    const node = value as Record<string, unknown>;
    value = node['@id'] ?? node['@value'];
  }
  if (typeof value !== 'string') return '';
  return value.split(/[#/:]/).pop() ?? value;
}

function operandText(value: unknown): string {
  const items = Array.isArray(value) ? value : [value];
  return items
    .map((item) =>
      typeof item === 'object' && item !== null
        ? String(
            (item as Record<string, unknown>)['@value'] ??
              (item as Record<string, unknown>)['@id'] ??
              ''
          )
        : String(item ?? '')
    )
    .filter(Boolean)
    .join(', ');
}

// Known terms read in the person's language; the rest are shown as sent.
export function describeDecisionConstraint(
  constraint: ApiConstraint,
  t: T
): string {
  const left = term(constraint.leftOperand);
  const operator = term(constraint.operator);
  const right = operandText(constraint.rightOperand);
  if (
    left in CONSTRAINT_OPERAND_LABEL_KEYS &&
    operator in CONSTRAINT_OPERATOR_LABEL_KEYS &&
    !Array.isArray(constraint.rightOperand)
  ) {
    return describeConstraint(
      {
        leftOperand: left as ConstraintLeftOperand,
        operator: operator as ConstraintOperator,
        rightOperand: right,
      },
      t
    );
  }
  return [left, operator, right].filter(Boolean).join(' ');
}

export function describeClauseAction(clause: ApiDecisionClause, t: T): string {
  const action = term(clause.action);
  return action in ODRL_ACTION_LABEL_KEYS
    ? t(ODRL_ACTION_LABEL_KEYS[action as OdrlAction])
    : action;
}

// The policy builder calls an obligation a duty.
export function clauseStyleKey(
  ruleType: ApiDecisionClause['rule_type']
): 'permission' | 'prohibition' | 'duty' {
  return ruleType === 'obligation' ? 'duty' : ruleType;
}

// ─── Refused calls ──────────────────────────────────────────────────────────
// Built on the review screens' classifier.

export interface ReceivedError {
  kind: ReviewErrorKind;
  // Per-field translation keys from a 400, keyed by the request field.
  fieldErrors: Record<string, string>;
  reasonKey?: string;
}

const RECEIVED_REASON_KEYS: Record<string, string> = {
  'Access request not found.': 'dataspace.receivedRequests.reasons.notFound',
  'The policy engine already declined this request.':
    'dataspace.receivedRequests.reasons.engineDeclined',
  'The publication is no longer live.':
    'dataspace.receivedRequests.reasons.publicationNotLive',
  'This request has already been decided.':
    'dataspace.receivedRequests.reasons.alreadyDecided',
  'You do not hold a dataspace role for any tenant.':
    'dataspace.receivedRequests.reasons.noDataspaceRole',
  'The member belongs to more than one organization, so a dataspace role cannot be used.':
    'dataspace.receivedRequests.reasons.severalOrganizations',
};

export function receivedReasonKeyFor(
  message: string | undefined
): string | undefined {
  if (!message) return undefined;
  return RECEIVED_REASON_KEYS[message.trim()] ?? reviewReasonKeyFor(message);
}

const FIELD_KEYS: Record<string, string> = {
  'A reason is required when declining an access request.':
    'dataspace.receivedRequests.fieldErrors.reasonRequired',
};

export function classifyReceivedError(error: unknown): ReceivedError {
  const base = classifyReviewError(error);
  const status =
    typeof error === 'object' && error !== null
      ? (error as { status?: unknown }).status
      : undefined;

  if (status === 401) {
    return {
      kind: 'forbidden',
      fieldErrors: {},
      reasonKey: receivedReasonKeyFor(base.serverMessage),
    };
  }
  if (status === 400) {
    const fields = Object.entries(base.fieldErrors);
    return fields.length > 0
      ? {
          kind: 'fields',
          fieldErrors: Object.fromEntries(
            fields.map(([field, message]) => [
              field,
              FIELD_KEYS[message.trim()] ??
                'dataspace.receivedRequests.fieldErrors.invalid',
            ])
          ),
        }
      : {
          kind: 'unknown',
          fieldErrors: {},
          reasonKey: receivedReasonKeyFor(base.serverMessage),
        };
  }
  return {
    kind: base.kind,
    fieldErrors: {},
    reasonKey: receivedReasonKeyFor(base.serverMessage),
  };
}

export function receivedErrorMessageKey(error: ReceivedError): string {
  return error.reasonKey ?? `dataspace.receivedRequests.errors.${error.kind}`;
}

// It moved on, it is gone, or the server failed after receiving it.
export function shouldRefreshAfterReceivedError(error: ReceivedError): boolean {
  return (
    error.kind === 'gone' ||
    error.kind === 'conflict' ||
    error.kind === 'server'
  );
}

// ─── Transfers ──────────────────────────────────────────────────────────────

export const TRANSFER_STATES: ApiTransferState[] = [
  'REQUESTED',
  'PROVISIONING',
  'STARTED',
  'COMPLETED',
  'FAILED',
  'TERMINATED',
];

export type TransferFilter = 'all' | ApiTransferState;

export function isTransferFilter(value: unknown): value is TransferFilter {
  return (
    value === 'all' ||
    (typeof value === 'string' && (TRANSFER_STATES as string[]).includes(value))
  );
}

// Every code DataspaceTransfer.ErrorCode can carry.
export const TRANSFER_ERROR_CODES = [
  'ASSET_NOT_PUBLISHED',
  'ASSET_REVOKED',
  'CONVERSION_FAILED',
  'DATA_NOT_FOUND',
  'INTERNAL_ERROR',
  'MULTIPLE_DATA_FILES',
  'PAYLOAD_TOO_LARGE',
  'PSEUDONYMIZATION_UNSUPPORTED',
  'TARGET_NOT_ALLOWED',
  'TARGET_REJECTED',
  'TARGET_UNREACHABLE',
  'TERMINATED',
  'WORKER_INTERRUPTED',
] as const;

const KNOWN_ERROR_CODES = new Set<string>(TRANSFER_ERROR_CODES);

// A code without a sentence of ours reads as an unknown error.
export function transferErrorKey(code: string): string | undefined {
  if (!code) return undefined;
  return KNOWN_ERROR_CODES.has(code)
    ? `dataspace.transfers.errorCodes.${code}`
    : 'dataspace.transfers.errorCodes.unknown';
}

// Every key these maps can produce, for the test that checks both locales.
export const RECEIVED_TRANSLATION_KEYS = Array.from(
  new Set([
    ...Object.values(RECEIVED_REASON_KEYS),
    ...Object.values(FIELD_KEYS),
    'dataspace.receivedRequests.fieldErrors.invalid',
    ...(
      [
        'fields',
        'forbidden',
        'gone',
        'conflict',
        'network',
        'server',
        'unknown',
      ] as ReviewErrorKind[]
    ).map((kind) => receivedErrorMessageKey({ kind, fieldErrors: {} })),
    ...TRANSFER_ERROR_CODES.map((code) => transferErrorKey(code)!),
    'dataspace.transfers.errorCodes.unknown',
  ])
);
