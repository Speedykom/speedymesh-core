import React, { useMemo } from 'react';
import * as JsDiff from 'diff';
import * as yaml from 'js-yaml';
import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import {
  useGetDataProductYAMLVersionQuery,
  useListDataProductYAMLVersionsQuery,
} from '@/modules/data-product/data-product';
import { DataProductVersion } from '@/modules/data-product/interface';
import { PageLoader } from '@/common/components/ui/PageLoader';

interface DifferenceViewerProps {
  dataProductId: string;
  objectName: string;
  versionId: string;
}

type DiffRowType = 'added' | 'removed' | 'context';

interface DiffRow {
  key: string;
  type: DiffRowType;
  oldLineNumber?: number;
  newLineNumber?: number;
  content: string;
}

const normalizeYaml = (yamlContent?: string) => {
  if (!yamlContent) {
    return '';
  }

  try {
    return yaml.dump(yaml.load(yamlContent), {
      lineWidth: -1,
      noRefs: true,
      sortKeys: false,
    });
  } catch {
    return yamlContent;
  }
};

const splitLines = (content: string) => {
  const withoutTrailingNewline = content.endsWith('\n')
    ? content.slice(0, -1)
    : content;

  return withoutTrailingNewline.split('\n');
};

const buildDiffRows = (oldContent: string, newContent: string): DiffRow[] => {
  let oldLineNumber = 1;
  let newLineNumber = 1;

  return JsDiff.diffLines(oldContent, newContent).flatMap((part, partIndex) => {
    const lines = splitLines(part.value);

    return lines.map((content, lineIndex) => {
      const rowType: DiffRowType = part.added
        ? 'added'
        : part.removed
          ? 'removed'
          : 'context';

      const row: DiffRow = {
        key: `${partIndex}-${lineIndex}-${oldLineNumber}-${newLineNumber}`,
        type: rowType,
        content,
      };

      if (part.added) {
        row.newLineNumber = newLineNumber;
        newLineNumber += 1;
      } else if (part.removed) {
        row.oldLineNumber = oldLineNumber;
        oldLineNumber += 1;
      } else {
        row.oldLineNumber = oldLineNumber;
        row.newLineNumber = newLineNumber;
        oldLineNumber += 1;
        newLineNumber += 1;
      }

      return row;
    });
  });
};

const countChangedLines = (rows: DiffRow[], type: DiffRowType) =>
  rows.filter((row) => row.type === type).length;

function VersionSummary({
  label,
  version,
}: {
  label: string;
  version?: DataProductVersion;
}) {
  const { formatDateTime } = useDateFormat();
  return (
    <div className="min-w-0 rounded border border-gray-200 bg-white p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className="mt-1 truncate font-mono text-xs text-gray-800">
        {version?.version_id || '-'}
      </p>
      {version?.last_modified && (
        <p className="mt-1 text-xs text-gray-500">
          {formatDateTime(version.last_modified)}
        </p>
      )}
    </div>
  );
}

function YamlPanel({ title, content }: { title: string; content: string }) {
  return (
    <section className="min-w-0 overflow-hidden rounded border border-gray-200 bg-white">
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-2">
        <h3 className="text-sm font-semibold text-gray-800">{title}</h3>
      </div>
      <pre className="max-h-[28rem] overflow-auto p-4 font-mono text-xs leading-5 text-gray-800">
        {content}
      </pre>
    </section>
  );
}

function DiffTable({
  rows,
  noChangesLabel,
}: {
  rows: DiffRow[];
  noChangesLabel: string;
}) {
  const hasChanges = rows.some(
    (row) => row.type === 'added' || row.type === 'removed'
  );

  if (!hasChanges) {
    return (
      <div className="rounded border border-gray-200 bg-white p-6 text-sm text-gray-600">
        {noChangesLabel}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded border border-gray-200 bg-white">
      <div className="max-h-[42rem] overflow-auto">
        <table className="min-w-full border-separate border-spacing-0 font-mono text-xs leading-5">
          <tbody>
            {rows.map((row) => {
              const isAdded = row.type === 'added';
              const isRemoved = row.type === 'removed';
              const marker = isAdded ? '+' : isRemoved ? '-' : ' ';

              return (
                <tr
                  key={row.key}
                  className={
                    isAdded
                      ? 'bg-green-50'
                      : isRemoved
                        ? 'bg-red-50'
                        : 'bg-white'
                  }
                >
                  <td className="w-12 select-none border-r border-gray-100 px-2 text-right text-gray-400">
                    {row.oldLineNumber || ''}
                  </td>
                  <td className="w-12 select-none border-r border-gray-100 px-2 text-right text-gray-400">
                    {row.newLineNumber || ''}
                  </td>
                  <td
                    className={
                      isAdded
                        ? 'w-8 select-none px-2 text-center font-semibold text-green-700'
                        : isRemoved
                          ? 'w-8 select-none px-2 text-center font-semibold text-red-700'
                          : 'w-8 select-none px-2 text-center text-gray-400'
                    }
                  >
                    {marker}
                  </td>
                  <td className="whitespace-pre px-2 py-0.5 text-gray-800">
                    {row.content || ' '}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DifferenceViewer({
  dataProductId,
  objectName,
  versionId,
}: DifferenceViewerProps) {
  const { t } = useTranslation();
  const isReady = Boolean(dataProductId && objectName && versionId);

  const {
    data,
    isError: hasVersionsError,
    isLoading: isLoadingVersions,
  } = useListDataProductYAMLVersionsQuery(
    {
      id: dataProductId,
      objectName,
    },
    { skip: !isReady }
  );

  const sortedVersions = useMemo(
    () =>
      (data?.versions || [])
        .slice()
        .sort(
          (a: DataProductVersion, b: DataProductVersion) =>
            new Date(b.last_modified).getTime() -
            new Date(a.last_modified).getTime()
        ),
    [data?.versions]
  );

  const currentVersionIndex = sortedVersions.findIndex(
    (version: DataProductVersion) => version.version_id === versionId
  );
  const currentVersion =
    currentVersionIndex >= 0 ? sortedVersions[currentVersionIndex] : undefined;
  const previousVersion =
    currentVersionIndex >= 0
      ? sortedVersions[currentVersionIndex + 1]
      : undefined;

  const {
    data: currentYamlResponse,
    isError: hasCurrentYamlError,
    isLoading: isLoadingCurrent,
  } = useGetDataProductYAMLVersionQuery(
    {
      objectName,
      versionId,
      id: dataProductId,
    },
    { skip: !isReady || !currentVersion }
  );

  const {
    data: previousYamlResponse,
    isError: hasPreviousYamlError,
    isLoading: isLoadingPrevious,
  } = useGetDataProductYAMLVersionQuery(
    {
      objectName,
      versionId: previousVersion?.version_id || '',
      id: dataProductId,
    },
    { skip: !isReady || !previousVersion }
  );

  const currentYaml = useMemo(
    () => normalizeYaml(currentYamlResponse?.yaml_content),
    [currentYamlResponse?.yaml_content]
  );
  const previousYaml = useMemo(
    () => normalizeYaml(previousYamlResponse?.yaml_content),
    [previousYamlResponse?.yaml_content]
  );
  const diffRows = useMemo(
    () => buildDiffRows(previousYaml, currentYaml),
    [previousYaml, currentYaml]
  );

  if (!isReady || isLoadingVersions || isLoadingCurrent || isLoadingPrevious) {
    return (
      <div className="bg-white rounded-[16px] border border-tremor-border min-h-[200px] flex items-center justify-center">
        <PageLoader />
      </div>
    );
  }

  if (hasVersionsError || hasCurrentYamlError || hasPreviousYamlError) {
    return (
      <div className="p-4 text-gray-600">{t('differenceViewer.loadError')}</div>
    );
  }

  if (!currentVersion) {
    return (
      <div className="p-4 text-gray-600">
        {t('differenceViewer.versionNotFound')}
      </div>
    );
  }

  if (!previousVersion) {
    return (
      <div className="p-4 text-gray-600">
        {t('dataProductHistory.noVersions')}
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 p-4">
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">
            {t('differenceViewer.changes')}
          </h2>
          <p className="text-sm text-gray-600">
            {t('differenceViewer.diffLabel')}
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <VersionSummary
            label={t('differenceViewer.source')}
            version={previousVersion}
          />
          <VersionSummary
            label={t('differenceViewer.target')}
            version={currentVersion}
          />
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-green-100 px-2 py-1 font-medium text-green-800">
            {t('differenceViewer.addedLines', {
              count: countChangedLines(diffRows, 'added'),
            })}
          </span>
          <span className="rounded bg-red-100 px-2 py-1 font-medium text-red-800">
            {t('differenceViewer.removedLines', {
              count: countChangedLines(diffRows, 'removed'),
            })}
          </span>
        </div>

        <DiffTable
          rows={diffRows}
          noChangesLabel={t('differenceViewer.noYamlChanges')}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <YamlPanel
          title={t('differenceViewer.sourceLabel')}
          content={previousYaml}
        />
        <YamlPanel
          title={t('differenceViewer.targetLabel')}
          content={currentYaml}
        />
      </section>
    </div>
  );
}
