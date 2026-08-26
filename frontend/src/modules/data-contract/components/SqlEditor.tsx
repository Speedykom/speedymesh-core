'use client';
import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { sql as cmSQL, PostgreSQL } from '@codemirror/lang-sql';
import { useTranslation } from 'react-i18next';
import {
  linter,
  lintGutter,
  type Diagnostic,
  type LintSource,
} from '@codemirror/lint';
import type { Extension } from '@codemirror/state';
import {
  autocompletion,
  completeFromList,
  Completion,
} from '@codemirror/autocomplete';
import { Parser, AST } from 'node-sql-parser';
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
  requirePlaceholders?: ('table' | 'column')[];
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
  requirePlaceholders: string[];
} = {
  dialect: 'PostgreSQL',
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
    'DO',
  ],
  allowPlaceholders: true,
  allowedCurlyPlaceholders: ['table', 'column'],
  requirePlaceholders: [],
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
  if (!d) return 'postgresql';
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
    // Replace by a same-length token to keep error positions stable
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
  const scrubbed = stripCommentsAndStrings(raw);
  const parts = scrubbed.split(';').filter((p) => p.trim().length > 0);
  return parts.length > 1;
}

function looksIncomplete(msg: string): boolean {
  const m = msg.toLowerCase();
  return (
    m.includes('end of input') ||
    m.includes('unexpected end') ||
    m.includes('incomplete')
  );
}

function humanizeSqlError(
  msg: string,
  blurred: boolean,
  t: (k: string, opts?: any) => string
): { message: string; severity: 'error' | 'warning' | 'info' } {
  if (looksIncomplete(msg)) {
    return {
      message: blurred
        ? t(
            'dataContract.addDataContract.qualityCheckSqlEditorKeyList.incompleteQuery'
          )
        : t(
            'dataContract.addDataContract.qualityCheckSqlEditorKeyList.incompleteQueryTyping'
          ),
      severity: blurred ? 'error' : 'info',
    };
  }
  if (msg.includes('Expected')) {
    return {
      message: t(
        'dataContract.addDataContract.qualityCheckSqlEditorKeyList.syntaxErrorGeneric'
      ),
      severity: blurred ? 'error' : 'warning',
    };
  }
  return {
    message:
      msg ||
      t('dataContract.addDataContract.qualityCheckSqlEditorKeyList.invalidSql'),
    severity: blurred ? 'error' : 'warning',
  };
}

// Exported helper: replace typed identifiers with placeholders (ignores strings/comments)
export function replaceIdentifiersWithPlaceholders(
  src: string,
  opts: { tableName?: string; columnName?: string }
): { sql: string } {
  const { tableName, columnName } = opts;
  if (!tableName && !columnName) return { sql: src };

  const IDENT = /[A-Za-z_][A-Za-z0-9_]*/y; // sticky + greedy
  let i = 0;
  let out = '';
  let inSL = false; // '
  let inDL = false; // "
  let inBT = false; // `
  let inLC = false; // --
  let inBC = false; // /* */

  while (i < src.length) {
    const ch = src[i];

    // Exit contexts
    if (inLC) {
      out += ch;
      if (ch === '\n') inLC = false;
      i++;
      continue;
    }
    if (inBC) {
      out += ch;
      if (ch === '*' && src[i + 1] === '/') {
        out += '/';
        i += 2;
        inBC = false;
        continue;
      }
      i++;
      continue;
    }
    if (inSL) {
      out += ch;
      if (ch === "'") {
        if (src[i + 1] === "'") {
          out += "'";
          i += 2;
          continue;
        }
        inSL = false;
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (inDL) {
      out += ch;
      if (ch === '"') {
        if (src[i + 1] === '"') {
          out += '"';
          i += 2;
          continue;
        }
        inDL = false;
        i++;
        continue;
      }
      i++;
      continue;
    }

    if (inBT) {
      out += ch;
      if (ch === '`') {
        if (src[i + 1] === '`') {
          out += '`';
          i += 2;
          continue;
        }
        inBT = false;
        i++;
        continue;
      }
      i++;
      continue;
    }

    // Enter contexts
    if (ch === '-' && src[i + 1] === '-') {
      out += ch;
      i++;
      out += src[i];
      i++;
      inLC = true;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      out += '/*';
      i += 2;
      inBC = true;
      continue;
    }
    if (ch === "'") {
      out += ch;
      i++;
      inSL = true;
      continue;
    }
    if (ch === '"') {
      out += ch;
      i++;
      inDL = true;
      continue;
    }
    if (ch === '`') {
      out += ch;
      i++;
      inBT = true;
      continue;
    }

    // Identifiers
    IDENT.lastIndex = i;
    const m = IDENT.exec(src);
    if (m) {
      const ident = m[0];
      const lower = ident.toLowerCase();
      const isTable = tableName && lower === tableName.toLowerCase();
      const isColumn = columnName && lower === columnName.toLowerCase();
      if (isColumn) out += '{column}';
      else if (isTable) out += '{table}';
      else out += ident;
      i = IDENT.lastIndex;
      continue;
    }

    // Default
    out += ch;
    i++;
  }

  return { sql: out };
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
  schema?: { tableName?: string; columnNames?: string[] };
  autoPlaceholder?: { tableName?: string; columnName?: string }; // auto-replace typed identifiers
}> = ({
  value,
  onChange,
  onErrorsChange,
  rules,
  height = '80px',
  placeholder,
  disabled,
  showHelp = true,
  schema,
  autoPlaceholder,
}) => {
  const { t } = useTranslation();
  const [errors, setErrors] = useState<SqlEditorError[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const [blurred, setBlurred] = useState(false);

  // Completions: placeholders, common functions, plus contract schema (table & columns)
  const completion = useMemo(() => {
    const items: Completion[] = [
      {
        label: '{table}',
        type: 'keyword',
        info: t(
          'dataContract.addDataContract.qualityCheckSqlEditorKeyList.completion.tablePlaceholderInfo'
        ),
      },
      {
        label: '{column}',
        type: 'keyword',
        info: t(
          'dataContract.addDataContract.qualityCheckSqlEditorKeyList.completion.columnPlaceholderInfo'
        ),
      },
      { label: 'COUNT(*)', type: 'function' },
      { label: 'AVG(', type: 'function' },
      { label: 'MIN(', type: 'function' },
      { label: 'MAX(', type: 'function' },
      { label: 'EXISTS(', type: 'function' },
    ];
    if (schema?.tableName) {
      items.push({
        label: schema.tableName,
        type: 'variable',
        info: t(
          'dataContract.addDataContract.qualityCheckSqlEditorKeyList.completion.tableNameInfo'
        ),
      } as any);
    }
    if (schema?.columnNames?.length) {
      items.push(
        ...schema.columnNames.map<Completion>((c) => ({
          label: c,
          type: 'variable',
          info: t(
            'dataContract.addDataContract.qualityCheckSqlEditorKeyList.completion.columnNameInfo'
          ),
        }))
      );
    }
    return autocompletion({ override: [completeFromList(items)] });
  }, [t, schema?.tableName, schema?.columnNames]);

  const serializedRules = JSON.stringify(rules ?? {});
  const memoizedRules = useMemo(
    () => JSON.parse(serializedRules) as SqlRules,
    [serializedRules]
  );

  const lintExt = useMemo<Extension>(() => {
    const parser = new Parser();
    const cfg: Required<typeof DEFAULT_RULES> = {
      ...DEFAULT_RULES,
      ...memoizedRules,
      allowedCurlyPlaceholders: (memoizedRules.allowedCurlyPlaceholders ??
        DEFAULT_RULES.allowedCurlyPlaceholders) as string[],
      requirePlaceholders: (
        memoizedRules.requirePlaceholders ?? DEFAULT_RULES.requirePlaceholders
      ).filter(
        (placeholder) => placeholder === 'table' || placeholder === 'column'
      ) as ('table' | 'column')[],
      dialect: (memoizedRules.dialect ?? DEFAULT_RULES.dialect) as string,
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
          message: t(
            'dataContract.addDataContract.qualityCheckSqlEditorKeyList.emptyQuery'
          ),
          severity: blurred ? 'error' : 'info',
        };
        diags.push(d);
        setErrors([{ message: d.message }]);
        onErrorsChange?.([{ message: d.message }]);
        return diags;
      }

      // Forbid `${...}`
      const badDollar = /\$\{\s*[^}]+\}/.exec(raw);
      if (badDollar) {
        const msg = t(
          'dataContract.addDataContract.qualityCheckSqlEditorKeyList.useCurlyPlaceholders',
          {
            table: '{table}',
            column: '{column}',
            expr: '${...}',
          }
        );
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

      // Block DDL/DML/DO
      if (cfg.blockKeywords.length) {
        const scrubbed = stripCommentsAndStrings(raw).toUpperCase();
        const re = new RegExp(
          `\\b(${cfg.blockKeywords.map((k) => k.toUpperCase()).join('|')})\\b`,
          'i'
        );
        const hit = scrubbed.match(re);
        if (hit) {
          const msg = t(
            'dataContract.addDataContract.qualityCheckSqlEditorKeyList.forbiddenKeyword',
            { keyword: hit[1].toUpperCase() }
          );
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
        const msg = t(
          'dataContract.addDataContract.qualityCheckSqlEditorKeyList.multipleStatements'
        );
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
        const parsed = parser.astify(preTrim, { database: dialect }) as
          | AST
          | AST[];
        const ast: AST | undefined = Array.isArray(parsed) ? parsed[0] : parsed;

        if (!ast) {
          // if parse produced nothing, surface a generic error
          const d: Diagnostic = {
            from: 0,
            to: code.length,
            message: t(
              'dataContract.addDataContract.qualityCheckSqlEditorKeyList.invalidSql'
            ),
            severity: 'error',
          };
          setErrors([{ message: d.message }]);
          onErrorsChange?.([{ message: d.message }]);
          return [d];
        }

        const type = String(ast?.type ?? '').toLowerCase();
        const hasWith = Boolean((ast as any)?.with);

        if (!cfg.allowNonSelect && type !== 'select') {
          const d: Diagnostic = {
            from: 0,
            to: code.length,
            message: t(
              'dataContract.addDataContract.qualityCheckSqlEditorKeyList.onlySelectAllowed'
            ),
            severity: 'error',
          };
          diags.push(d);
        }

        if (hasWith && cfg.allowCTE === false) {
          const d: Diagnostic = {
            from: 0,
            to: 1,
            message: t(
              'dataContract.addDataContract.qualityCheckSqlEditorKeyList.cteNotAllowed'
            ),
            severity: 'error',
          };
          diags.push(d);
        }

        // Unknown placeholders -> warning
        if (unknown.size > 0) {
          const d: Diagnostic = {
            from: 0,
            to: 1,
            message: t(
              'dataContract.addDataContract.qualityCheckSqlEditorKeyList.unknownPlaceholders',
              {
                placeholders: Array.from(unknown)
                  .map((n) => `{${n}}`)
                  .join(', '),
              }
            ),
            severity: 'warning',
          };
          diags.push(d);
        }

        // check required placeholders
        if (cfg.requirePlaceholders.length > 0) {
          const missing = cfg.requirePlaceholders.filter(
            (n) => !found.has(n.toLowerCase())
          );
          if (missing.length > 0) {
            const msg =
              t(
                'dataContract.addDataContract.qualityCheckSqlEditorKeyList.expectedAllPlaceholders',
                {
                  placeholders: missing.map((p) => `{${p}}`).join(', '),
                }
              ) ||
              `Query must include: ${missing.map((p) => `{${p}}`).join(', ')}`;
            const d: Diagnostic = {
              from: 0,
              to: 1,
              message: msg,
              severity: 'error',
            };
            diags.push(d);
          }
        }

        // Ensure scalar result — allow EXISTS(...)
        const cols = Array.isArray((ast as any)?.columns)
          ? (ast as any).columns
          : [];
        const isExists =
          cols.length === 1 &&
          cols[0]?.expr &&
          String(cols[0].expr.type || '').toLowerCase() === 'exists';
        if (type === 'select' && !isExists && cols.length !== 1) {
          const sev: 'warning' | 'info' = blurred ? 'warning' : 'info';
          const d: Diagnostic = {
            from: 0,
            to: 1,
            message: t(
              'dataContract.addDataContract.qualityCheckSqlEditorKeyList.scalarResultHint'
            ),
            severity: sev,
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
        const rawMsg = e?.message || 'Invalid SQL syntax.';
        const h = humanizeSqlError(rawMsg, blurred, t);
        const m = rawMsg.match(/line\s+(\d+)\s+col(?:umn)?\s+(\d+)/i);
        if (m) {
          const line = Number(m[1]);
          const col = Number(m[2]);
          const lineInfo = view.state.doc.line(line);
          const from = Math.min(
            lineInfo.from + (col - 1),
            view.state.doc.length
          );
          const to = Math.min(from + 1, view.state.doc.length);
          const err = [{ message: h.message, line, column: col }];
          setErrors(err);
          onErrorsChange?.(err);
          const d: Diagnostic = {
            from,
            to,
            message: h.message,
            severity: h.severity,
          };
          return [d];
        }
        const err = [{ message: h.message }];
        setErrors(err);
        onErrorsChange?.(err);
        const d: Diagnostic = {
          from: 0,
          to: code.length,
          message: h.message,
          severity: h.severity,
        };
        return [d];
      }
    };

    // delay to avoid jitter while typing
    return linter(runLint, { delay: 600 });
  }, [onErrorsChange, memoizedRules, touched, blurred, t]);

  const insertExample = (sql: string) => onChange(sql);

  return (
    <div
      className="rounded-lg border border-gray-300"
      aria-describedby="sql-check-hint"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 bg-gray-50">
        <div id="sql-check-hint" className="text-xs text-gray-600">
          {t(
            'dataContract.addDataContract.qualityCheckSqlEditorKeyList.toolbarTitle'
          )}
        </div>
        {showHelp && (
          <button
            type="button"
            onClick={() => setHelpOpen((o) => !o)}
            className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
            aria-expanded={helpOpen}
          >
            {helpOpen
              ? t(
                  'dataContract.addDataContract.qualityCheckSqlEditorKeyList.hideHelp'
                )
              : t(
                  'dataContract.addDataContract.qualityCheckSqlEditorKeyList.showHelp'
                )}
          </button>
        )}
      </div>

      {/* Editor */}
      <div className="focus-within:ring-2 focus-within:ring-primary">
        <CodeMirror
          value={value}
          onChange={(v) => {
            if (!touched) setTouched(true);
            let next = v;
            if (
              autoPlaceholder &&
              (autoPlaceholder.tableName || autoPlaceholder.columnName)
            ) {
              const conv = replaceIdentifiersWithPlaceholders(next, {
                tableName: autoPlaceholder.tableName,
                columnName: autoPlaceholder.columnName,
              });
              next = conv.sql;
            }
            onChange(next);
          }}
          onFocus={() => {
            setTouched(true);
            setBlurred(false);
          }}
          onBlur={() => setBlurred(true)}
          height={height}
          extensions={[
            cmSQL({ dialect: PostgreSQL }),
            completion,
            lintExt,
            lintGutter(),
          ]}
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
                ? t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.lineCol',
                    {
                      line: e.line,
                      column: e.column,
                      message: e.message,
                    }
                  )
                : e.message}
            </div>
          ))}
        </div>
      )}

      {/* Help / Hints */}
      {showHelp && helpOpen && (
        <div className="px-3 py-3 border-t border-gray-200 bg-white text-sm text-gray-700 space-y-3">
          <div className="font-medium">
            {t(
              'dataContract.addDataContract.qualityCheckSqlEditorKeyList.helpTitle'
            ) || 'How to write a quality check'}
          </div>

          <ol className="list-decimal pl-5 space-y-1">
            <li>
              {t(
                'dataContract.addDataContract.qualityCheckSqlEditorKeyList.helpBullets.singleSelect'
              ) ||
                'Write one SELECT that returns a single number (or use EXISTS(...)).'}
            </li>
            <li>
              {t(
                'dataContract.addDataContract.qualityCheckSqlEditorKeyList.helpBullets.placeholdersLead'
              ) || 'Use {table} and, for column checks, {column}.'}
              <div className="text-xs text-gray-600">
                {t(
                  'dataContract.addDataContract.qualityCheckSqlEditorKeyList.helpBullets.placeholdersAutoTip'
                ) ||
                  'We auto-suggest your table/columns and can replace typed names with placeholders.'}
              </div>
            </li>
            <li>
              {t(
                'dataContract.addDataContract.columnPlaceholderRequiresProperty'
              ) || 'If you use {column}, pick a Property-level check.'}
            </li>
            <li>
              {t(
                'dataContract.addDataContract.qualityCheckSqlEditorKeyList.helpBullets.addConstraint'
              ) ||
                'After saving, attach a constraint (e.g. mustBe: 0) and a threshold to decide pass/fail.'}
            </li>
          </ol>

          <div>
            <div className="font-medium mb-2">
              {t(
                'dataContract.addDataContract.qualityCheckSqlEditorKeyList.insertableExamplesLabel'
              ) || 'Examples'}
            </div>
            <div className="grid md:grid-cols-3 gap-3">
              <div className="p-2 rounded border border-gray-200">
                <div className="font-medium mb-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.exampleNoNullsTitle'
                  )}{' '}
                </div>
                <div className="text-xs text-gray-600 mb-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.exampleNoNullsDesc'
                  )}{' '}
                </div>
                <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                  {`SELECT COUNT(*) FROM {table} WHERE {column} IS NULL`}
                </pre>
                <div className="text-xs text-gray-600 mt-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.pairWith'
                  ) || 'Pair with'}{' '}
                  <b>
                    <code>mustBe: 0</code>
                  </b>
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
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.insertBtn'
                  ) || 'Insert'}
                </button>
              </div>

              <div className="p-2 rounded border border-gray-200">
                <div className="font-medium mb-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.exampleRowCountTitle'
                  )}{' '}
                </div>
                <div className="text-xs text-gray-600 mb-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.exampleRowCountDesc'
                  )}
                </div>
                <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                  {`SELECT COUNT(*) FROM {table}`}
                </pre>
                <div className="text-xs text-gray-600 mt-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.pairWith'
                  ) || 'Pair with'}{' '}
                  <b>
                    <code>mustBeGreaterThan: 0</code>
                  </b>
                </div>
                <button
                  type="button"
                  onClick={() => insertExample('SELECT COUNT(*) FROM {table}')}
                  className="mt-2 text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
                >
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.insertBtn'
                  ) || 'Insert'}
                </button>
              </div>
              <div className="p-2 rounded border border-gray-200">
                <div className="font-medium mb-1">
                  {' '}
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.exampleBoundsTitle'
                  )}{' '}
                </div>
                <div className="text-xs text-gray-600 mb-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.exampleBoundsDesc'
                  )}
                </div>
                <pre className="bg-gray-50 p-2 rounded text-xs overflow-x-auto">
                  {`SELECT COUNT(*) FROM {table} WHERE {column} < 0 OR {column} > 100`}
                </pre>
                <div className="text-xs text-gray-600 mt-1">
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.pairWith'
                  )}{' '}
                  <b>
                    <code>mustBe: 0</code>.
                  </b>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    insertExample(
                      'SELECT COUNT(*) FROM {table} WHERE {column} < 0 OR {column} > 100'
                    )
                  }
                  className="mt-2 text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-100"
                >
                  {t(
                    'dataContract.addDataContract.qualityCheckSqlEditorKeyList.insertBtn'
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
