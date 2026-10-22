import { useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { FileSearch } from 'lucide-react';
import Button from '@/common/components/ui/Button';
import Dropdown from '@/common/components/ui/Dropdown/Dropdown';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import ColumnsEditor from './ColumnsEditor';
import { useSampleFileConnectionMutation } from '../connection';
import { Connection, FileSampleDetails } from '../interface';
import {
  DELIMITERS,
  Delimiter,
  FileColumn,
  fileColumnProblems,
  fileColumnsAreValid,
} from '../utils/webFile';

/** "Use the template as it is": no saved connection, edited in Hop. */
export const FILE_NO_CONNECTION = 'manual';

/** How many columns the preview table shows. */
const PREVIEW_COLUMNS = 6;

export interface FileSource {
  connectionId: string | null;
  delimiter: Delimiter;
  columns: FileColumn[];
}

export const initialFileSource = (): FileSource => ({
  connectionId: null,
  delimiter: 'auto',
  columns: [],
});

interface WebFileSourceFormProps {
  connections: Connection[];
  value: FileSource;
  onChange: (value: FileSource) => void;
}

const labelClass = 'block text-[13px] font-medium text-ink mb-1.5';
const hintClass = 'text-[12.5px] text-tremor-content';

export default function WebFileSourceForm({
  connections,
  value,
  onChange,
}: WebFileSourceFormProps) {
  const { t } = useTranslation();
  const [sampleFile, { isLoading: reading }] =
    useSampleFileConnectionMutation();
  const [file, setFile] = useState<FileSampleDetails | null>(null);
  const [readMessage, setReadMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const usingConnection =
    !!value.connectionId && value.connectionId !== FILE_NO_CONNECTION;
  const set = (patch: Partial<FileSource>) => onChange({ ...value, ...patch });
  const problems = fileColumnProblems(value.columns);

  // Read the start of the file and offer all its columns.
  const read = async () => {
    if (!value.connectionId) return;
    try {
      const result = await sampleFile({
        id: value.connectionId,
        delimiter: value.delimiter,
      }).unwrap();
      setReadMessage({ ok: result.ok, text: result.message });
      if (!result.ok || !result.details) return;
      setFile(result.details);
      onChange({
        ...value,
        columns: result.details.columns.map(({ name, path, type }) => ({
          name,
          path,
          type,
        })),
      });
    } catch {
      setReadMessage({ ok: false, text: t('connections.file.readFailed') });
    }
  };

  const previewColumns = file
    ? value.columns
        .filter((c) => file.header.includes(c.path.trim()))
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
          data-testid="file-connection-select"
          placeholder={t('connections.file.connectionPlaceholder')}
          value={value.connectionId}
          onChange={(connectionId: string) => {
            setFile(null);
            setReadMessage(null);
            set({ connectionId, columns: [] });
          }}
          options={[
            ...connections.map((c) => ({
              value: c.id,
              label: c.name,
              description: c.summary,
            })),
            {
              value: FILE_NO_CONNECTION,
              label: t('connections.file.noConnection'),
            },
          ]}
        />
        <p className={hintClass}>
          {usingConnection
            ? t('connections.file.usingSaved')
            : t('connections.file.editInHop')}
        </p>
      </div>

      {usingConnection && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-[200px]">
              <label className={labelClass}>
                {t('connections.file.delimiter')}
              </label>
              <Dropdown
                value={value.delimiter}
                onChange={(delimiter: Delimiter) => set({ delimiter })}
                options={DELIMITERS.map((d) => ({
                  value: d,
                  label: t(`connections.file.delimiters.${d}`),
                }))}
              />
            </div>
            <Button
              variant="neutral"
              size="sm"
              icon={FileSearch}
              loading={reading}
              onClick={read}
            >
              {t('connections.file.read')}
            </Button>
          </div>
          {readMessage && (
            <InlineAlert
              variant={readMessage.ok ? 'success' : 'error'}
              message={readMessage.text}
            />
          )}

          <div className="flex flex-col gap-2">
            <label className={labelClass}>
              {t('connections.api.columns')}{' '}
              <span className="text-danger">*</span>
            </label>
            <p className={hintClass}>{t('connections.file.columnsHint')}</p>
            <ColumnsEditor
              columns={value.columns}
              onChange={(columns) => set({ columns })}
              namePlaceholder="district"
              pathPlaceholder={t('connections.file.headerPlaceholder')}
              nameError={(index) =>
                problems[index] && problems[index] !== 'path'
                  ? t(`connections.file.problem.${problems[index]}`)
                  : undefined
              }
              pathError={(index) =>
                problems[index] === 'path'
                  ? t('connections.file.problem.path')
                  : undefined
              }
            />
          </div>

          {previewColumns.length > 0 && file && (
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
                    {file.sample.map((row, i) => (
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

          <InlineAlert variant="info" message={t('connections.file.limits')} />
        </>
      )}
    </div>
  );
}

/** Whether the form can be submitted as it is. */
export function fileSourceIsValid(value: FileSource): boolean {
  if (!value.connectionId || value.connectionId === FILE_NO_CONNECTION) {
    return true;
  }
  return fileColumnsAreValid(value.columns);
}
