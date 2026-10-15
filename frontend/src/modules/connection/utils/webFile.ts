// The web CSV template's settings as the wizard edits them. Mirrors the
// checks in backend/utils/update_hpl_file.py (web_file_columns), so a form
// the wizard accepts is one the backend accepts.
// Type-only imports are erased, keeping this module independent.
import type { ColumnType } from '../interface';

export interface FileColumn {
  name: string;
  /** The CSV header the column is read from. */
  path: string;
  type?: ColumnType;
}

/** Every row keeps its line number under this name. */
export const ROW_NUMBER = 'row_number';

export const DELIMITERS = [
  'auto',
  'comma',
  'semicolon',
  'tab',
  'pipe',
] as const;
export type Delimiter = (typeof DELIMITERS)[number];

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER = /^[^;=\r\n]+$/;

/** What the backend receives: name=Header;name:type=Header (empty rows skipped). */
export function serializeFileColumns(columns: FileColumn[]): string {
  return columns
    .filter((c) => c.name.trim() || c.path.trim())
    .map((c) =>
      !c.type || c.type === 'text'
        ? `${c.name.trim()}=${c.path.trim()}`
        : `${c.name.trim()}:${c.type}=${c.path.trim()}`
    )
    .join(';');
}

export type FileColumnProblem = 'name' | 'path' | 'reserved' | 'duplicate';

/** One problem per row index, for the rows that have one. */
export function fileColumnProblems(
  columns: FileColumn[]
): Record<number, FileColumnProblem> {
  const problems: Record<number, FileColumnProblem> = {};
  const seen = new Set<string>();
  columns.forEach((column, index) => {
    const name = column.name.trim();
    const path = column.path.trim();
    if (!name && !path) return;
    if (!NAME.test(name)) problems[index] = 'name';
    else if (!HEADER.test(path)) problems[index] = 'path';
    else if (name === ROW_NUMBER) problems[index] = 'reserved';
    else if (seen.has(name)) problems[index] = 'duplicate';
    seen.add(name);
  });
  return problems;
}

/** At least one column, and none with a problem. */
export function fileColumnsAreValid(columns: FileColumn[]): boolean {
  return (
    serializeFileColumns(columns) !== '' &&
    Object.keys(fileColumnProblems(columns)).length === 0
  );
}
