// The REST API template's settings as the wizard edits them. Mirrors the
// checks in backend/utils/update_hpl_file.py (check_api_request,
// api_columns), so a form the wizard accepts is one the backend accepts.
// Type-only imports are erased, keeping this module independent.
import type { ColumnType } from '../interface';

export interface ApiColumn {
  name: string;
  path: string;
  type?: ColumnType;
}

/** Every row keeps the full row as JSON under this name. */
export const ROW_JSON = 'row_json';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SEGMENT = '[^.\\[\\];=\\s]+(?:\\[\\d+\\])?';
const FIELD_PATH = new RegExp(`^${SEGMENT}(?:\\.${SEGMENT})*$`);
const REQUEST_PATH = /^[A-Za-z0-9._~!$&'()*+,;=:@%/-]*$/;
const DOT_SEGMENT = /(^|\/)\.\.?(\/|$)/;

/** A path under the connection's base URL, such as v1/indicators. */
export function isValidRequestPath(path: string): boolean {
  const value = path.trim();
  return (
    REQUEST_PATH.test(value) &&
    !value.startsWith('/') &&
    !DOT_SEGMENT.test(value)
  );
}

/** Query parameters without spaces, a fragment or a leading ?. */
export function isValidQuery(query: string): boolean {
  const value = query.trim();
  return !/[\s#]/.test(value) && !value.startsWith('?');
}

/** Spaces typed in a query become %20, the way APIs expect them. */
export function encodeQuerySpaces(query: string): string {
  return query.trim().replace(/ +/g, (spaces) => '%20'.repeat(spaces.length));
}

/** A field path such as data.items or name[0].family; empty is allowed. */
export function isValidFieldPath(path: string): boolean {
  const value = path.trim();
  return value === '' || FIELD_PATH.test(value);
}

/** What the backend receives: name=path;name:type=path (empty rows skipped). */
export function serializeApiColumns(columns: ApiColumn[]): string {
  return columns
    .filter((c) => c.name.trim() || c.path.trim())
    .map((c) =>
      !c.type || c.type === 'text'
        ? `${c.name.trim()}=${c.path.trim()}`
        : `${c.name.trim()}:${c.type}=${c.path.trim()}`
    )
    .join(';');
}

export type ApiColumnProblem = 'name' | 'path' | 'reserved' | 'duplicate';

/** One problem per row index, for the rows that have one. */
export function apiColumnProblems(
  columns: ApiColumn[]
): Record<number, ApiColumnProblem> {
  const problems: Record<number, ApiColumnProblem> = {};
  const seen = new Set<string>();
  columns.forEach((column, index) => {
    const name = column.name.trim();
    const path = column.path.trim();
    if (!name && !path) return;
    if (!NAME.test(name)) problems[index] = 'name';
    else if (!FIELD_PATH.test(path)) problems[index] = 'path';
    else if (name === ROW_JSON) problems[index] = 'reserved';
    else if (seen.has(name)) problems[index] = 'duplicate';
    seen.add(name);
  });
  return problems;
}
