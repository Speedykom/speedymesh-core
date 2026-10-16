// How the wizard words a test run's result. Kept free of imports for
// independent consumers.

/** What kind of failure a template's named reason is, for its headline. */
export type FailureKind =
  | 'config'
  | 'auth'
  | 'http'
  | 'invalid'
  | 'limit'
  | 'empty'
  | 'size'
  | 'other';

/** FHIR_PAGE_LIMIT -> 'limit', DHIS2_HTTP_ERROR -> 'http', ... */
export function failureKind(reason?: string | null): FailureKind {
  const value = reason ?? '';
  if (/_CONFIG_ERROR$/.test(value)) return 'config';
  if (/_AUTH_ERROR$/.test(value)) return 'auth';
  if (/_HTTP_ERROR$/.test(value)) return 'http';
  if (/_INVALID_RESPONSE$/.test(value) || /_UNSUPPORTED_PERIOD$/.test(value))
    return 'invalid';
  if (/_PAGE_LIMIT$/.test(value)) return 'limit';
  if (/_EMPTY_EXTRACTION$/.test(value)) return 'empty';
  if (/_TOO_LARGE$/.test(value)) return 'size';
  return 'other';
}

/** A Parquet type as people call it: int64 -> whole number, ... */
export function typeLabel(parquetType: string): string {
  if (/^(u?int(8|16|32|64))$/.test(parquetType)) return 'integer';
  if (/^(float|double|halffloat)$/.test(parquetType)) return 'number';
  if (/^decimal/.test(parquetType)) return 'number';
  if (parquetType === 'bool') return 'boolean';
  if (/^date32|^date64/.test(parquetType)) return 'date';
  if (/^timestamp/.test(parquetType)) return 'datetime';
  return 'text';
}

/** The template's named failure in a Hop or Airflow log, the last one when several:
 * "Error: FHIR_PAGE_LIMIT: more than 20 pages … (script#13)". Mirrors
 * backend/pipeline/sample_run.py. */
export function namedFailure(
  log: string
): { reason: string; message: string } | null {
  const pattern =
    /\b((?:DHIS2|FHIR|API|FILE)_[A-Z_]+): (.+?)(?: \(script#\d+\))?$/gm;
  let found: { reason: string; message: string } | null = null;
  for (const match of log.matchAll(pattern)) {
    found = { reason: match[1], message: match[2].trim() };
  }
  return found;
}
