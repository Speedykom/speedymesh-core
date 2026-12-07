import type { RelayError } from '../interface';

/** The codes the tab words in the person's language (appAccess.errors.*). */
const KNOWN_CODES = new Set([
  'role_already_granted',
  'last_tenant_admin',
  'forbidden',
  'invalid',
  'not_found',
  'conflict',
  'refused',
  'exchange_failed',
]);

export type ErrorKind =
  | { kind: 'unknown' }
  | { kind: 'not_sent'; key: string }
  | { kind: 'refused'; key: string };

const isRelayError = (data: unknown): data is RelayError =>
  !!data &&
  typeof data === 'object' &&
  typeof (data as RelayError).outcome === 'string' &&
  typeof (data as RelayError).code === 'string';

/**
 * What a failed call tells the person. Anything that is not a clear refusal of
 * the app is "unknown": a timeout, a network error, a gateway error, an answer
 * the tab does not understand. Never "nothing changed" by assumption.
 */
export const classifyError = (error: unknown): ErrorKind => {
  const data =
    error && typeof error === 'object'
      ? (error as { data?: unknown }).data
      : undefined;
  if (isRelayError(data)) {
    const key = `appAccess.errors.${
      KNOWN_CODES.has(data.code) ? data.code : 'refused'
    }`;
    if (data.outcome === 'refused') return { kind: 'refused', key };
    if (data.outcome === 'not_sent') return { kind: 'not_sent', key };
  }
  return { kind: 'unknown' };
};

export const isForbidden = (error: unknown): boolean => {
  const data =
    error && typeof error === 'object'
      ? (error as { data?: unknown }).data
      : undefined;
  return (
    isRelayError(data) &&
    data.outcome === 'refused' &&
    data.code === 'forbidden'
  );
};
