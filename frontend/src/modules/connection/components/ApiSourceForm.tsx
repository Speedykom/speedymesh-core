import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { ScanSearch, Sparkles } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import Input from '@/common/components/ui/Input/Input';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ColumnsEditor from './ColumnsEditor';
import { useSampleConnectionMutation } from '../connection';
import { ApiSampleDetails, Connection } from '../interface';
import {
  ApiColumn,
  apiColumnProblems,
  encodeQuerySpaces,
  isValidFieldPath,
  isValidQuery,
  isValidRequestPath,
  PAGING,
  Paging,
  PagingField,
  pagingProblems,
} from '../utils/apiSource';

/** "Use the template as it is": no saved connection, edited in Hop. */
export const API_NO_CONNECTION = 'manual';

/** How many suggested columns a first look fills in. */
const FIRST_COLUMNS = 12;
/** How many columns the preview table shows. */
const PREVIEW_COLUMNS = 6;

export interface ApiSource {
  connectionId: string | null;
  path: string;
  query: string;
  rowsPath: string;
  paging: Paging;
  nextPath: string;
  pageParam: string;
  sizeParam: string;
  pageSize: string;
  pageStart: string;
  columns: ApiColumn[];
}

export const initialApiSource = (): ApiSource => ({
  connectionId: null,
  path: '',
  query: '',
  rowsPath: '',
  paging: 'none',
  nextPath: '',
  pageParam: '',
  sizeParam: '',
  pageSize: '',
  pageStart: '',
  columns: [],
});

interface ApiSourceFormProps {
  connections: Connection[];
  value: ApiSource;
  onChange: (value: ApiSource) => void;
}

const labelClass = 'block text-[13px] font-medium text-ink mb-1.5';
const hintClass = 'text-[12.5px] text-tremor-content';

export default function ApiSourceForm({
  connections,
  value,
  onChange,
}: ApiSourceFormProps) {
  const { t } = useTranslation();
  const [sampleConnection, { isLoading: looking }] =
    useSampleConnectionMutation();
  const [answer, setAnswer] = useState<ApiSampleDetails | null>(null);
  const [lookMessage, setLookMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const usingConnection =
    !!value.connectionId && value.connectionId !== API_NO_CONNECTION;
  const set = (patch: Partial<ApiSource>) => onChange({ ...value, ...patch });
  const problems = apiColumnProblems(value.columns);
  const pagingIssues = pagingProblems(value);
  const pagingError = (field: PagingField) =>
    pagingIssues[field]
      ? t(`connections.api.paging.problem.${pagingIssues[field]}`)
      : undefined;
  const requestIsValid =
    isValidRequestPath(value.path) && isValidQuery(value.query);

  // Read one answer through the connection and fill in what it suggests.
  const look = async (rowsPath?: string) => {
    if (!value.connectionId || !requestIsValid) return;
    const query = encodeQuerySpaces(value.query);
    try {
      const result = await sampleConnection({
        id: value.connectionId,
        path: value.path.trim(),
        query,
        rowsPath,
      }).unwrap();
      setLookMessage({ ok: result.ok, text: result.message });
      if (!result.ok || !result.details) return;
      const details = result.details;
      setAnswer(details);
      onChange({
        ...value,
        query,
        rowsPath: details.rowsPath,
        // A next-page link in the answer is the simplest way to page.
        ...(rowsPath === undefined && details.nextLinks[0]
          ? { paging: 'next_link' as Paging, nextPath: details.nextLinks[0] }
          : {}),
        columns: details.columns
          .slice(0, FIRST_COLUMNS)
          .map(({ name, path, type }) => ({ name, path, type })),
      });
    } catch {
      setLookMessage({ ok: false, text: t('connections.api.lookFailed') });
    }
  };

  const previewColumns = answer
    ? value.columns
        .filter((c) => answer.sample.some((row) => c.path.trim() in row))
        .slice(0, PREVIEW_COLUMNS)
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <label className={labelClass}>{t('connections.picker.label')}</label>
          <Link
            href="/pipelines?tab=connections"
            className="text-[13px] font-medium text-primary hover:underline"
          >
            {t('connections.picker.manage')}
          </Link>
        </div>
        <Dropdown
          data-testid="api-connection-select"
          placeholder={t('connections.api.connectionPlaceholder')}
          value={value.connectionId}
          onChange={(connectionId: string) => {
            setAnswer(null);
            setLookMessage(null);
            set({ connectionId });
          }}
          options={[
            ...connections.map((c) => ({
              value: c.id,
              label: c.name,
              description: c.summary,
            })),
            {
              value: API_NO_CONNECTION,
              label: t('connections.api.noConnection'),
            },
          ]}
        />
        <p className={hintClass}>
          {usingConnection
            ? t('connections.api.usingSaved')
            : t('connections.api.editInHop')}
        </p>
      </div>

      {usingConnection && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="api-path"
              label={t('connections.api.path')}
              placeholder="v1/indicators"
              hint={t('connections.api.pathHint')}
              value={value.path}
              onChange={(e) => set({ path: e.target.value })}
              error={
                isValidRequestPath(value.path)
                  ? undefined
                  : t('connections.api.pathInvalid')
              }
            />
            <Input
              id="api-query"
              label={t('connections.api.query')}
              placeholder="country=KEN&year=2026"
              hint={t('connections.api.queryHint')}
              value={value.query}
              onChange={(e) => set({ query: e.target.value })}
              onBlur={() => set({ query: encodeQuerySpaces(value.query) })}
              error={
                isValidQuery(encodeQuerySpaces(value.query))
                  ? undefined
                  : t('connections.api.queryInvalid')
              }
            />
          </div>

          <div className="flex flex-col gap-2">
            <Button
              variant="neutral"
              size="sm"
              icon={ScanSearch}
              className="self-start"
              loading={looking}
              disabled={!requestIsValid}
              onClick={() => look()}
            >
              {t('connections.api.look')}
            </Button>
            {lookMessage && (
              <InlineAlert
                variant={lookMessage.ok ? 'success' : 'error'}
                message={lookMessage.text}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Input
                id="api-rows-path"
                label={t('connections.api.rowsPath')}
                placeholder="data.items"
                hint={t('connections.api.rowsPathHint')}
                value={value.rowsPath}
                onChange={(e) => set({ rowsPath: e.target.value })}
                error={
                  isValidFieldPath(value.rowsPath)
                    ? undefined
                    : t('connections.api.fieldPathInvalid')
                }
              />
              {answer && answer.rowLists.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {answer.rowLists.slice(0, 6).map((list) => (
                    <button
                      key={list.path}
                      type="button"
                      onClick={() => look(list.path)}
                      className={`rounded-full border px-2.5 py-0.5 text-[12px] font-mono ${
                        list.path === value.rowsPath
                          ? 'border-primary text-primary'
                          : 'border-tremor-border text-tremor-content hover:border-primary'
                      }`}
                    >
                      {list.path || t('connections.api.topLevel')} ·{' '}
                      {list.count}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className={labelClass}>
                {t('connections.api.paging.label')}
              </label>
              <Dropdown
                ariaLabel={t('connections.api.paging.label')}
                value={value.paging}
                onChange={(paging: Paging) => set({ paging })}
                options={PAGING.map((paging) => ({
                  value: paging,
                  label: t(`connections.api.paging.${paging}`),
                }))}
              />
              <p className={`mt-1 ${hintClass}`}>
                {t(`connections.api.paging.${value.paging}Hint`)}
              </p>
            </div>
          </div>

          {value.paging === 'next_link' && (
            <Input
              id="api-next-path"
              label={t('connections.api.nextPath')}
              placeholder="next"
              hint={t('connections.api.nextPathHint')}
              value={value.nextPath}
              onChange={(e) => set({ nextPath: e.target.value })}
              error={pagingError('nextPath')}
            />
          )}
          {(value.paging === 'page' || value.paging === 'offset') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                id="api-page-param"
                label={t(`connections.api.paging.${value.paging}Param`)}
                placeholder={value.paging === 'page' ? 'page' : 'offset'}
                value={value.pageParam}
                onChange={(e) => set({ pageParam: e.target.value })}
                error={pagingError('pageParam')}
              />
              <Input
                id="api-page-start"
                label={t('connections.api.paging.start')}
                placeholder={value.paging === 'page' ? '1' : '0'}
                value={value.pageStart}
                onChange={(e) => set({ pageStart: e.target.value })}
                error={pagingError('pageStart')}
              />
              <Input
                id="api-size-param"
                label={t('connections.api.paging.sizeParam')}
                placeholder="limit"
                hint={t('connections.api.paging.sizeParamHint')}
                value={value.sizeParam}
                onChange={(e) => set({ sizeParam: e.target.value })}
                error={pagingError('sizeParam')}
              />
              <Input
                id="api-page-size"
                label={t('connections.api.paging.pageSize')}
                placeholder="100"
                value={value.pageSize}
                onChange={(e) => set({ pageSize: e.target.value })}
                error={pagingError('pageSize')}
              />
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <label className={labelClass}>
                {t('connections.api.columns')}
              </label>
              <Button
                variant="ghost"
                size="sm"
                icon={Sparkles}
                disabled={!answer?.columns.length}
                onClick={() =>
                  set({
                    columns: (answer?.columns ?? []).map(
                      ({ name, path, type }) => ({ name, path, type })
                    ),
                  })
                }
              >
                {t('connections.api.useAllFields', {
                  number: answer?.columns.length ?? 0,
                })}
              </Button>
            </div>
            <p className={hintClass}>{t('connections.api.columnsHint')}</p>
            <ColumnsEditor
              columns={value.columns}
              onChange={(columns) => set({ columns })}
              namePlaceholder="district"
              pathPlaceholder="location.district"
              nameError={(index) =>
                problems[index] && problems[index] !== 'path'
                  ? t(`connections.api.problem.${problems[index]}`)
                  : undefined
              }
              pathError={(index) =>
                problems[index] === 'path'
                  ? t('connections.api.fieldPathInvalid')
                  : undefined
              }
            />
          </div>

          {previewColumns.length > 0 && answer && (
            <div className="flex flex-col gap-1.5">
              <label className={labelClass}>
                {t('connections.api.preview')}
              </label>
              <div className="overflow-x-auto rounded-lg border border-tremor-border">
                <table className="w-full text-[12.5px]">
                  <thead>
                    <tr className="bg-surface-muted border-b border-tremor-border">
                      {previewColumns.map((c) => (
                        <th
                          key={c.name}
                          className="text-left px-3 py-2 font-medium text-ink whitespace-nowrap"
                        >
                          {c.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {answer.sample.map((row, i) => (
                      <tr
                        key={i}
                        className="border-b border-tremor-border last:border-0"
                      >
                        {previewColumns.map((c) => (
                          <td
                            key={c.name}
                            className="px-3 py-1.5 text-tremor-content whitespace-nowrap max-w-[220px] truncate"
                          >
                            {row[c.path.trim()] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <InlineAlert variant="info" message={t('connections.api.limits')} />
        </>
      )}
    </div>
  );
}

/** Whether the form can be submitted as it is. */
export function apiSourceIsValid(value: ApiSource): boolean {
  if (!value.connectionId || value.connectionId === API_NO_CONNECTION) {
    return true;
  }
  return (
    isValidRequestPath(value.path) &&
    isValidQuery(encodeQuerySpaces(value.query)) &&
    isValidFieldPath(value.rowsPath) &&
    Object.keys(pagingProblems(value)).length === 0 &&
    Object.keys(apiColumnProblems(value.columns)).length === 0
  );
}
