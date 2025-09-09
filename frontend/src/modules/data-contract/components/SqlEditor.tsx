'use client';
import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { sql as cmSQL } from '@codemirror/lang-sql';
import {
  linter,
  lintGutter,
  type Diagnostic,
  type LintSource,
} from '@codemirror/lint';
import type { Extension } from '@codemirror/state';
import { autocompletion, completeFromList } from '@codemirror/autocomplete';
import { Parser } from 'node-sql-parser';
import type { ReactCodeMirrorProps } from '@uiw/react-codemirror';

const CodeMirror = dynamic<ReactCodeMirrorProps>(
  () => import('@uiw/react-codemirror').then((m) => m.default),
  { ssr: false }
);

export type SqlEditorError = {
  message: string;
  line?: number;
  column?: number;
};

export type SqlRules = {
  dialect?:
    | 'MySQL'
    | 'Postgres'
    | 'PostgreSQL'
    | 'SQLite'
    | 'MariaDB'
    | 'Hive'
    | 'Athena'
    | string;
  allowMultipleStatements?: boolean; // default: false
  allowNonSelect?: boolean; // default: false (SELECT-only)
  allowCTE?: boolean; // default: true
  blockKeywords?: string[]; // extra hard blocks
  allowPlaceholders?: boolean; // default: true
  requireOneOfPlaceholders?: ('table' | 'column')[];
  allowedCurlyPlaceholders?: ('table' | 'column' | string)[];
};

const DEFAULT_RULES: Required<
  Omit<
    SqlRules,
    'dialect' | 'allowedCurlyPlaceholders' | 'requireOneOfPlaceholders'
  >
> & {
  dialect: string;
  allowedCurlyPlaceholders: string[];
  requireOneOfPlaceholders: string[];
} = {
  dialect: 'MySQL',
  allowMultipleStatements: false,
  allowNonSelect: false,
  allowCTE: true,
  blockKeywords: [
    'INSERT',
    'UPDATE',
    'DELETE',
    'DROP',
    'TRUNCATE',
    'ALTER',
    'CREATE',
    'MERGE',
    'REPLACE',
    'CALL',
    'COPY',
    'GRANT',
    'REVOKE',
    'COMMIT',
    'ROLLBACK',
    'SET',
  ],
  allowPlaceholders: true,
  allowedCurlyPlaceholders: ['table', 'column'],
  requireOneOfPlaceholders: [],
};

/* ---------- utils ---------- */

function stripCommentsAndStrings(s: string): string {
  let out = s.replace(/\/\*[\s\S]*?\*\//g, ' ');
  out = out.replace(/--.*$/gm, ' ');
  out = out.replace(/'(?:''|[^'])*'/g, (m) => ' '.repeat(m.length));
  out = out.replace(/"(?:\"|[^"])*"/g, (m) => ' '.repeat(m.length));
  out = out.replace(/`(?:``|[^`])*`/g, (m) => ' '.repeat(m.length));
  return out;
}

function parserDialect(d?: string): string {
  if (!d) return 'mysql';
  const x = d.toLowerCase();
  if (x.startsWith('postgres')) return 'postgresql';
  if (x === 'mysql') return 'mysql';
  if (x === 'mariadb') return 'mariadb';
  if (x === 'sqlite') return 'sqlite';
  if (x === 'hive' || x === 'athena') return 'hive';
  return d; // let the lib try
}

function preprocessCurlyPlaceholders(
  src: string,
  allowed: string[]
): { sql: string; found: Set<string>; unknown: Set<string> } {
  const found = new Set<string>();
  const unknown = new Set<string>();
  const allowLC = allowed.map((a) => a.toLowerCase());

  const sql = src.replace(/\{([A-Za-z0-9_]+)\}/g, (m, name) => {
    const key = String(name).toLowerCase();
    if (allowLC.includes(key)) found.add(key);
    else unknown.add(name);
    // replace by same-length safe token to preserve error positions
    const base = 'x' + key.replace(/[^A-Za-z0-9_]/g, '_');
    let repl = base;
    if (repl.length < m.length)
      repl = (repl + '_'.repeat(m.length)).slice(0, m.length);
    if (repl.length > m.length) repl = repl.slice(0, m.length);
    return repl;
  });

  return { sql, found, unknown };
}

function hasMultipleStatements(raw: string): boolean {
  // trailing semicolon OK, more than one real statement not OK
  const scrubbed = stripCommentsAndStrings(raw);
  const parts = scrubbed.split(';').filter((p) => p.trim().length > 0);
  return parts.length > 1;
}

/* ---------- component ---------- */

export const SqlEditor: React.FC<{
  value: string;
  onChange: (v: string) => void;
  onErrorsChange?: (errors: SqlEditorError[]) => void;
  rules?: SqlRules;
  height?: string;
  placeholder?: string;
  disabled?: boolean;
  showHelp?: boolean; // default true
}> = ({
  value,
  onChange,
  onErrorsChange,
  rules,
  height = '220px',
  placeholder,
  disabled,
  showHelp = true,
}) => {
  const [errors, setErrors] = useState<SqlEditorError[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [touched, setTouched] = useState(false);

  // lightweight autocomplete for placeholders & common funcs
  const placeholderCompletion = autocompletion({
    override: [
      completeFromList([
        {
          label: '{table}',
          type: 'keyword',
          info: 'Replaced by the table/view name',
        },
        {
          label: '{column}',
          type: 'keyword',
          info: 'Replaced by the column name',
        },
        { label: 'COUNT(*)', type: 'function' },
        { label: 'AVG(', type: 'function' },
        { label: 'MIN(', type: 'function' },
        { label: 'MAX(', type: 'function' },
      ]),
    ],
  });

  const lintExt = useMemo<Extension>(() => {
    const parser = new Parser();
    const cfg: Required<typeof DEFAULT_RULES> = {
      ...DEFAULT_RULES,
      ...(rules || {}),
      allowedCurlyPlaceholders: (rules?.allowedCurlyPlaceholders ??
        DEFAULT_RULES.allowedCurlyPlaceholders) as string[],
      requireOneOfPlaceholders: (rules?.requireOneOfPlaceholders ??
        DEFAULT_RULES.requireOneOfPlaceholders) as string[],
      dialect: (rules?.dialect ?? DEFAULT_RULES.dialect) as string,
    };
    const dialect = parserDialect(cfg.dialect);

    const runLint: LintSource = (view) => {
      const diags: Diagnostic[] = [];
      const code = view.state.doc.toString();
      const raw = code.trim();

      if (!raw) {
        if (!touched) {
          setErrors([]);
          onErrorsChange?.([]);
          return [];
        }
        const d: Diagnostic = {
          from: 0,
          to: code.length,
          message: 'Query cannot be empty.',
          severity: 'error',
        };
        diags.push(d);
        setErrors([{ message: d.message }]);
        onErrorsChange?.([{ message: d.message }]);
        return diags;
      }

      // Forbid `${...}`
      const badDollar = /\$\{\s*[^}]+\}/.exec(raw);
      if (badDollar) {
        const msg =
          'Use curly placeholders like {table} / {column}. `${...}` is not supported.';
        const d: Diagnostic = {
          from: badDollar.index!,
          to: badDollar.index! + badDollar[0].length,
          message: msg,
          severity: 'error',
        };
        diags.push(d);
        setErrors([{ message: msg }]);
        onErrorsChange?.([{ message: msg }]);
        return diags;
      }

      // Block DDL/DML
      if (cfg.blockKeywords.length) {
        const scrubbed = stripCommentsAndStrings(raw).toUpperCase();
        const re = new RegExp(
          `\\b(${cfg.blockKeywords.map((k) => k.toUpperCase()).join('|')})\\b`,
          'i'
        );
        const hit = scrubbed.match(re);
        if (hit) {
          const msg = `Forbidden keyword detected: ${hit[1].toUpperCase()}. Only read-only checks are allowed.`;
          const d: Diagnostic = {
            from: 0,
            to: code.length,
            message: msg,
            severity: 'error',
          };
          diags.push(d);
          setErrors([{ message: msg }]);
          onErrorsChange?.([{ message: msg }]);
          return diags;
        }
      }

      // Multiple statements
      if (!cfg.allowMultipleStatements && hasMultipleStatements(raw)) {
        const msg =
          'Multiple statements are not allowed. Remove extra semicolons.';
        const d: Diagnostic = {
          from: 0,
          to: code.length,
          message: msg,
          severity: 'error',
        };
        diags.push(d);
        setErrors([{ message: msg }]);
        onErrorsChange?.([{ message: msg }]);
        return diags;
      }

      // Preprocess curly placeholders before parsing
      let preSQL = raw;
      let found = new Set<string>();
      let unknown = new Set<string>();
      if (cfg.allowPlaceholders) {
        const res = preprocessCurlyPlaceholders(
          raw,
          cfg.allowedCurlyPlaceholders
        );
        preSQL = res.sql;
        found = res.found;
        unknown = res.unknown;
      }

      try {
        const preTrim = preSQL.trimEnd().replace(/;$/, '');
        let ast: any = parser.astify(preTrim, { database: dialect });
        if (Array.isArray(ast)) ast = ast[0];

        const type = String(ast?.type ?? '').toLowerCase();
        const hasWith = Boolean(ast?.with);

        if (!cfg.allowNonSelect && type !== 'select') {
          const d: Diagnostic = {
            from: 0,
            to: code.length,
            message: 'Only SELECT queries are allowed for quality checks.',
            severity: 'error',
          };
          diags.push(d);
        }

        if (hasWith && cfg.allowCTE === false) {
          const d: Diagnostic = {
            from: 0,
            to: 1,
            message: 'CTE (WITH ...) is not allowed by policy.',
            severity: 'error',
          };
          diags.push(d);
        }

        // Unknown placeholders -> warning
        if (unknown.size > 0) {
          const d: Diagnostic = {
            from: 0,
            to: 1,
            message: `Unknown placeholder(s): ${Array.from(unknown)
              .map((n) => `{${n}}`)
              .join(', ')}.`,
            severity: 'warning',
          };
          diags.push(d);
        }

        // Optional: require at least one placeholder
        if (cfg.requireOneOfPlaceholders.length > 0) {
          const needed = cfg.requireOneOfPlaceholders.some((n) =>
            found.has(n.toLowerCase())
          );
          if (!needed) {
            const d: Diagnostic = {
              from: 0,
              to: 1,
              message: `Expected one of placeholders: ${cfg.requireOneOfPlaceholders.map((p) => `{${p}}`).join(', ')}.`,
              severity: 'warning',
            };
            diags.push(d);
          }
        }

        // Heuristic: single-column scalar
        if (
          type === 'select' &&
          Array.isArray(ast.columns) &&
          ast.columns.length !== 1
        ) {
          const d: Diagnostic = {
            from: 0,
            to: 1,
            message:
              'This query should return a single value (one column), e.g. COUNT(*) or a boolean.',
            severity: 'warning',
          };
          diags.push(d);
        }

        const hard = diags.filter((d) => d.severity === 'error');
        const asErrors = hard.length
          ? hard.map((d) => ({ message: d.message }))
          : [];
        setErrors(asErrors);
        onErrorsChange?.(asErrors);

        return diags;
      } catch (e: any) {
        const msg = e?.message || 'Invalid SQL syntax.';
        const m = msg.match(/line\s+(\d+)\s+col(?:umn)?\s+(\d+)/i);
        if (m) {
          const line = Number(m[1]);
          const col = Number(m[2]);
          const lineInfo = view.state.doc.line(line);
          const from = Math.min(
            lineInfo.from + (col - 1),
            view.state.doc.length
          );
          const to = Math.min(from + 1, view.state.doc.length);
          const err = [{ message: msg, line, column: col }];
          setErrors(err);
          onErrorsChange?.(err);
          const d: Diagnostic = { from, to, message: msg, severity: 'error' };
          return [d];
        }
        const err = [{ message: msg }];
        setErrors(err);
        onErrorsChange?.(err);
        const d: Diagnostic = {
          from: 0,
          to: code.length,
          message: msg,
          severity: 'error',
        };
        return [d];
      }
    };

    return linter(runLint, { delay: 300 });
  }, [onErrorsChange, JSON.stringify(rules ?? {}), touched]);

  const insertExample = (sql: string) => onChange(sql);

  return (
    <div className="rounded-lg border border-gray-300">
      {/* Simple toolbar (help only) */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 bg-gray-50">
        <div className="text-xs text-gray-600">SQL quality check</div>
        {showHelp && (
          <button
            type="button"
            onClick={() => setHelpOpen((o) => !o)}
            className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
            aria-expanded={helpOpen}
          >
            {helpOpen ? 'Hide help' : 'Show help'}
          </button>
        )}
      </div>

      {/* Editor */}
      <div className="focus-within:ring-2 focus-within:ring-primary">
        <CodeMirror
          value={value}
          onChange={(v) => {
            if (!touched) setTouched(true);
            onChange(v);
          }}
          onFocus={() => setTouched(true)}
          height={height}
          extensions={[cmSQL(), placeholderCompletion, lintExt, lintGutter()]}
          basicSetup={{
            lineNumbers: true,
            autocompletion: true,
            bracketMatching: true,
            highlightActiveLine: true,
          }}
          placeholder={placeholder}
          readOnly={!!disabled}
        />
      </div>

      {/* Inline errors */}
      {touched && errors.length > 0 && (
        <div className="px-3 py-2 text-sm text-red-600 border-t border-gray-200 bg-red-50">
          {errors.map((e, i) => (
            <div key={i}>
              {e.line && e.column
                ? `Line ${e.line}, Col ${e.column}: ${e.message}`
                : e.message}
            </div>
          ))}
        </div>
      )}

      {/* Help / Hints */}
      {showHelp && helpOpen && (
        <div className="px-3 py-3 border-t border-gray-200 bg-white text-sm text-gray-700 space-y-3">
          <div className="font-medium">How to write SQL quality checks</div>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              Use curly placeholders: <code>{'{table}'}</code>,{' '}
              <code>{'{column}'}</code>. The CLI will replace them.
            </li>
            <li>
              Provide a single, read-only SQL statement that returns one numeric
              or boolean value.
            </li>
            <li>
              No DDL/DML (INSERT/UPDATE/DELETE/…); no multiple statements; avoid
              trailing semicolons.
            </li>
            <li>
              CTEs (<code>WITH</code>) are{' '}
              {rules?.allowCTE === false ? 'not allowed' : 'allowed'}.
            </li>
          </ul>

          <p className="text-xs text-gray-600">
            Here are some examples you can insert directly or follow:
          </p>

          <div className="grid md:grid-cols-2 gap-3">
            <div className="p-2 rounded border border-gray-200">
              <div className="font-medium mb-1">Count NULLs in a column</div>
              <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                {`SELECT COUNT(*) FROM {table} WHERE {column} IS NULL`}
              </pre>
              <div className="text-xs text-gray-600 mt-1">
                Pair with <code>mustBe: 0</code> to assert no NULLs.
              </div>
              <button
                type="button"
                onClick={() =>
                  insertExample(
                    'SELECT COUNT(*) FROM {table} WHERE {column} IS NULL'
                  )
                }
                className="mt-2 text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
              >
                Insert
              </button>
            </div>

            <div className="p-2 rounded border border-gray-200">
              <div className="font-medium mb-1">Row count should be &gt; 0</div>
              <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                {`SELECT COUNT(*) FROM {table}`}
              </pre>
              <div className="text-xs text-gray-600 mt-1">
                Pair with <code>mustBeGreaterThan: 0</code>.
              </div>
              <button
                type="button"
                onClick={() => insertExample('SELECT COUNT(*) FROM {table}')}
                className="mt-2 text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
              >
                Insert
              </button>
            </div>

            <div className="p-2 rounded border border-gray-200">
              <div className="font-medium mb-1">% of NULLs below threshold</div>
              <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                {`SELECT 100.0 * SUM(CASE WHEN {column} IS NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0) FROM {table}`}
              </pre>
              <div className="text-xs text-gray-600 mt-1">
                Pair with <code>mustBeLessOrEqualTo: 5</code> (for ≤ 5%).
              </div>
              <button
                type="button"
                onClick={() =>
                  insertExample(
                    'SELECT 100.0 * SUM(CASE WHEN {column} IS NULL THEN 1 ELSE 0 END) / NULLIF(COUNT(*),0) FROM {table}'
                  )
                }
                className="mt-2 text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
              >
                Insert
              </button>
            </div>

            <div className="p-2 rounded border border-gray-200">
              <div className="font-medium mb-1">Duplicate keys count</div>
              <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                {`SELECT COUNT(*) FROM (
  SELECT {column}, COUNT(*) c
  FROM {table}
  GROUP BY {column}
  HAVING COUNT(*) > 1
) dups`}
              </pre>
              <div className="text-xs text-gray-600 mt-1">
                Pair with <code>mustBe: 0</code>.
              </div>
              <button
                type="button"
                onClick={() =>
                  insertExample(
                    `SELECT COUNT(*) FROM (
  SELECT {column}, COUNT(*) c
  FROM {table}
  GROUP BY {column}
  HAVING COUNT(*) > 1
) dups`
                  )
                }
                className="mt-2 text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
              >
                Insert
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
