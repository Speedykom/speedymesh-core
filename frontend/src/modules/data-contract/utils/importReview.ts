// Pure helpers for the schema import review screen, kept free of React so
// independent consumers can run them directly.

import type { ImportWarningItem } from '../interface';

/** One column row in the review table. */
export interface DetectedColumn {
  propertyName: string;
  logicalType: string;
  constraints: string[];
  /** The name the importer proposed. Never changes when the person edits the
   * name, so a warning can still be matched to its row. */
  sourceName: string;
  included: boolean;
}

export interface ColumnSummary {
  found: number;
  included: number;
  skipped: number;
  /** Columns the importer had to rename (odd characters, duplicates). */
  renamed: number;
}

// The backend codes that mean "this column was renamed" (utils/schema_import.py).
// Their detail reads "original -> new".
const RENAME_CODES = new Set(['property_renamed', 'duplicate_property_name']);

export const isRenameWarning = (code: string): boolean =>
  RENAME_CODES.has(code);

const renameTarget = (w: ImportWarningItem): string =>
  w.detail.split('->').pop()?.trim() ?? '';

/** Plain numbers for the line above the table. */
export function summarizeColumns(
  rows: DetectedColumn[],
  warnings: ImportWarningItem[]
): ColumnSummary {
  const included = rows.filter((r) => r.included).length;
  return {
    found: rows.length,
    included,
    skipped: rows.length - included,
    renamed: warnings.filter((w) => isRenameWarning(w.code)).length,
  };
}

/** Split warnings into the ones that belong to one column (shown on that row)
 * and the general ones (shown in the block above the table). A warning that
 * names a column the table does not have stays general, so nothing is lost. */
export function groupWarningsByColumn(
  rows: DetectedColumn[],
  warnings: ImportWarningItem[]
): {
  byRow: Record<number, ImportWarningItem[]>;
  general: ImportWarningItem[];
} {
  const byRow: Record<number, ImportWarningItem[]> = {};
  const general: ImportWarningItem[] = [];
  for (const w of warnings) {
    const key = isRenameWarning(w.code) ? renameTarget(w) : (w.property ?? '');
    const index = key ? rows.findIndex((r) => r.sourceName === key) : -1;
    if (index === -1) {
      general.push(w);
    } else {
      (byRow[index] ||= []).push(w);
    }
  }
  return { byRow, general };
}

const MAX_EXAMPLE_LENGTH = 24;

/** A few distinct example values of one column, from the preview rows. */
export function exampleValues(
  sampleRows: Record<string, unknown>[] | undefined,
  name: string,
  max = 3
): string[] {
  const seen = new Set<string>();
  for (const row of sampleRows ?? []) {
    const value = row?.[name];
    if (value === null || value === undefined) continue;
    const text = String(
      typeof value === 'object' ? JSON.stringify(value) : value
    ).trim();
    if (!text) continue;
    seen.add(
      text.length > MAX_EXAMPLE_LENGTH
        ? `${text.slice(0, MAX_EXAMPLE_LENGTH - 1)}…`
        : text
    );
    if (seen.size >= max) break;
  }
  return [...seen];
}

/** Indexes of the rows that match the search box (name or proposed name). */
export function visibleIndexes(
  rows: DetectedColumn[],
  query: string
): number[] {
  const needle = query.trim().toLowerCase();
  const all = rows.map((_, index) => index);
  if (!needle) return all;
  return all.filter(
    (index) =>
      rows[index].propertyName.toLowerCase().includes(needle) ||
      rows[index].sourceName.toLowerCase().includes(needle)
  );
}

/** Whether all, none or some of the given rows are included. */
export function inclusionState(
  rows: DetectedColumn[],
  indexes: number[]
): 'all' | 'none' | 'some' {
  if (indexes.length === 0) return 'none';
  const included = indexes.filter((i) => rows[i].included).length;
  if (included === 0) return 'none';
  return included === indexes.length ? 'all' : 'some';
}

/** A copy of the rows with the given ones included or left out. */
export function setIncluded(
  rows: DetectedColumn[],
  indexes: number[],
  included: boolean
): DetectedColumn[] {
  const chosen = new Set(indexes);
  return rows.map((row, index) =>
    chosen.has(index) ? { ...row, included } : row
  );
}

export type ReviewFilter = 'all' | 'added' | 'attention' | 'left-out';

/** A column needs a second look when it will be imported but has a note on it,
 * clashes with an existing column, has a name that is not valid, or has no
 * type yet. Columns left out never need attention. */
export function needsAttention(
  row: DetectedColumn,
  state: { hasWarning: boolean; clashes: boolean; nameValid: boolean }
): boolean {
  if (!row.included) return false;
  return (
    state.hasWarning ||
    state.clashes ||
    !state.nameValid ||
    !row.propertyName.trim() ||
    !row.logicalType
  );
}

/** Narrow the given row indexes to the chosen filter (`added` = the ones that
 * will be imported). `attention` is the set
 * of indexes that need a second look. */
export function applyFilter(
  rows: DetectedColumn[],
  indexes: number[],
  filter: ReviewFilter,
  attention: Set<number>
): number[] {
  if (filter === 'attention') return indexes.filter((i) => attention.has(i));
  if (filter === 'added') return indexes.filter((i) => rows[i].included);
  if (filter === 'left-out') return indexes.filter((i) => !rows[i].included);
  return indexes;
}

/** Move one row up (-1) or down (+1). Returns the same array when it cannot move. */
export function moveRow<T>(rows: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= rows.length || target < 0 || target >= rows.length)
    return rows;
  const next = [...rows];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Give every included row among the given indexes the same type. */
export function setTypeFor(
  rows: DetectedColumn[],
  indexes: number[],
  logicalType: string
): DetectedColumn[] {
  const chosen = new Set(indexes);
  return rows.map((row, index) =>
    chosen.has(index) && row.included ? { ...row, logicalType } : row
  );
}

/** Add a constraint to every included row among the given indexes. */
export function addConstraintFor(
  rows: DetectedColumn[],
  indexes: number[],
  constraint: string
): DetectedColumn[] {
  const chosen = new Set(indexes);
  return rows.map((row, index) =>
    chosen.has(index) && row.included && !row.constraints.includes(constraint)
      ? { ...row, constraints: [...row.constraints, constraint] }
      : row
  );
}

/** Remove every constraint from the included rows among the given indexes. */
export function clearConstraintsFor(
  rows: DetectedColumn[],
  indexes: number[]
): DetectedColumn[] {
  const chosen = new Set(indexes);
  return rows.map((row, index) =>
    chosen.has(index) && row.included && row.constraints.length > 0
      ? { ...row, constraints: [] }
      : row
  );
}

/** Whether anything differs from what the file proposed: names, types,
 * constraints, which columns are kept, or their order. */
export function isModified(
  initial: DetectedColumn[],
  rows: DetectedColumn[]
): boolean {
  if (initial.length !== rows.length) return true;
  return rows.some((row, index) => {
    const before = initial[index];
    return (
      row.sourceName !== before.sourceName ||
      row.propertyName !== before.propertyName ||
      row.logicalType !== before.logicalType ||
      row.included !== before.included ||
      row.constraints.length !== before.constraints.length ||
      row.constraints.some((c, i) => c !== before.constraints[i])
    );
  });
}
