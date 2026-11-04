import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Clock,
  CloudOff,
  Columns3,
  Database,
  HardDrive,
  Hash,
  Info,
  Loader2,
  Lock,
  RotateCw,
  SearchX,
} from 'lucide-react';
import { EmptyState } from '@/common/components/ui/EmptyState';
import Button from '@/common/components/ui/Button';
import type {
  ApiPreviewColumn,
  ReviewDataStructure,
  TeamReviewDataPreview,
} from '../interface';
import { classifyReviewError } from '../review-errors';
import { useBackendReason } from '../review-decision';

// The parts of an RTK Query result the Data tab reads.
export interface PreviewQueryState<T> {
  data?: T;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  error?: unknown;
  refetch: () => unknown;
}

const TYPE_COLOR: Record<string, string> = {
  string: 'text-gray-500',
  datetime: 'text-amber-700',
  date: 'text-amber-700',
  time: 'text-amber-700',
  bool: 'text-amber-700',
  int: 'text-blue-600',
  float: 'text-blue-600',
  decimal: 'text-blue-600',
};

function useLocale() {
  const { i18n } = useTranslation();
  return i18n.language === 'fr' ? 'fr-FR' : 'en-GB';
}

// Binary units, as the product pages show sizes, in the reader's locale
// (1.2 MB / 1,2 Mo).
export function formatSize(bytes: number, locale: string): string {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: units[unit],
    unitDisplay: 'short',
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
}

// Domain and output port, for the modal's facts grid. Shown as a dash while
// the preview loads or when it couldn't be loaded; the Data tab says why.
export function ReviewDataFacts({
  preview,
}: {
  preview: ReviewDataStructure | undefined;
}) {
  const { t } = useTranslation();
  const pending = preview === undefined;
  return (
    <>
      <div>
        <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
          {t('dataspace.review.dataPreview.domainLabel')}
        </dt>
        <dd className="text-gray-800">
          {pending
            ? '—'
            : (preview.domain ?? t('dataspace.review.dataPreview.noDomain'))}
        </dd>
      </div>
      <div>
        <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
          {t('dataspace.review.dataPreview.outputPortLabel')}
        </dt>
        <dd className="text-gray-800 font-mono text-[12px] break-all">
          {pending
            ? '—'
            : (preview.outputPortLocation ?? (
                <span className="font-sans text-[13px]">
                  {t('dataspace.review.dataPreview.noOutputPort')}
                </span>
              ))}
        </dd>
      </div>
    </>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof Hash;
  value: string;
  label: string;
}) {
  return (
    <div>
      <p className="flex items-center gap-1.5 text-[15px] font-semibold text-gray-900">
        <Icon className="w-3.5 h-3.5 text-gray-400" />
        {value}
      </p>
      <p className="text-[11px] text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}

function DataStats({
  preview,
  rowsLabelKey,
}: {
  preview: ReviewDataStructure;
  rowsLabelKey: string;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const unknown = t('dataspace.review.dataPreview.unknown');
  return (
    <div className="flex items-center gap-6">
      <Stat
        icon={Hash}
        value={
          preview.rowCount === null
            ? unknown
            : preview.rowCount.toLocaleString(locale)
        }
        label={t(rowsLabelKey)}
      />
      <Stat
        icon={HardDrive}
        value={
          preview.sizeBytes === null
            ? unknown
            : formatSize(preview.sizeBytes, locale)
        }
        label={t('dataspace.review.dataPreview.sizeLabel')}
      />
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-[12px] text-gray-500">{children}</p>;
}

// Why the output's figures are missing, when they are. The columns may still
// be known from the data contract.
function DataStatusNote({ preview }: { preview: ReviewDataStructure }) {
  const { t } = useTranslation();
  if (preview.dataStatus === 'available') return null;
  const unavailable = preview.dataStatus === 'unavailable';
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
      {unavailable ? (
        <CloudOff className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-700" />
      ) : (
        <Info className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-700" />
      )}
      <div className="text-[12.5px] text-amber-900">
        <p className="font-medium">
          {unavailable
            ? t('dataspace.review.dataPreview.unavailableTitle')
            : t('dataspace.review.dataPreview.noDataTitle')}
        </p>
        <p className="text-amber-800/80">
          {unavailable
            ? t('dataspace.review.dataPreview.unavailableDescription')
            : t('dataspace.review.dataPreview.noDataDescription')}
        </p>
      </div>
    </div>
  );
}

function NoStructure() {
  const { t } = useTranslation();
  return (
    <EmptyState
      variant="flat"
      icon={Columns3}
      title={t('dataspace.review.dataPreview.noStructureTitle')}
      description={t('dataspace.review.dataPreview.noStructureDescription')}
    />
  );
}

function ColumnChips({ columns }: { columns: ApiPreviewColumn[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {columns.map((col) => (
        <span
          key={col.name}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-[12.5px]"
        >
          <span className="font-medium text-gray-800">{col.name}</span>
          <span className={TYPE_COLOR[col.type] ?? 'text-gray-500'}>
            {col.type}
          </span>
        </span>
      ))}
    </div>
  );
}

// A missing value reads as a muted "null", so it isn't mistaken for an empty
// one. A long value is cut off with its full text on hover, so one wide
// column doesn't stretch the table.
function SampleCell({ value }: { value: string | null }) {
  const { t } = useTranslation();
  if (value === null) {
    return (
      <span className="italic text-gray-500">
        {t('dataspace.review.dataPreview.nullValue')}
      </span>
    );
  }
  return (
    <span className="block max-w-[240px] truncate" title={value || undefined}>
      {value}
    </span>
  );
}

function SampleTable({
  columns,
  rows,
}: {
  columns: ApiPreviewColumn[];
  rows: Record<string, string | null>[];
}) {
  return (
    <div className="border border-gray-200 rounded-lg overflow-x-auto">
      <table className="w-full text-left">
        <thead>
          <tr className="bg-gray-50 border-b border-gray-200">
            {columns.map((col) => (
              <th
                key={col.name}
                scope="col"
                className="px-3 py-2 text-[11.5px] font-medium text-gray-500 whitespace-nowrap"
              >
                {col.name}
                <span
                  className={`ml-1 font-normal ${TYPE_COLOR[col.type] ?? 'text-gray-500'}`}
                >
                  {col.type}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-gray-100 last:border-0">
              {columns.map((col) => (
                <td
                  key={col.name}
                  className="px-3 py-2 text-[12.5px] text-gray-700 whitespace-nowrap"
                >
                  <SampleCell value={row[col.name] ?? null} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A decided or withdrawn publication opens read only. The preview endpoints
// answer only for what is waiting for the caller, so this is not fetched.
export function DataNotUnderReview() {
  const { t } = useTranslation();
  return (
    <EmptyState
      variant="flat"
      icon={Clock}
      title={t('dataspace.review.dataPreview.notUnderReviewTitle')}
      description={t('dataspace.review.dataPreview.notUnderReviewDescription')}
    />
  );
}

// Loading, or why the preview couldn't be loaded, read the same way as the
// queues' own load errors: a refusal is not a lost connection.
function PreviewState<T>({
  query,
  children,
}: {
  query: PreviewQueryState<T>;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation();
  const reason = useBackendReason();

  if (query.isError) {
    const classified = classifyReviewError(query.error);
    let icon = AlertTriangle;
    let title = t('dataspace.review.dataPreview.loadError.title');
    let description = t('dataspace.review.dataPreview.loadError.description');
    if (classified.kind === 'gone') {
      icon = SearchX;
      title = t('dataspace.review.dataPreview.loadError.goneTitle');
      description = t('dataspace.review.dataPreview.loadError.goneDescription');
    } else if (classified.kind === 'forbidden') {
      icon = Lock;
      title = t('dataspace.review.loadError.forbiddenTitle');
      description = reason(
        classified.serverMessage,
        'dataspace.review.loadError.forbiddenDescription'
      );
    } else if (classified.kind === 'network') {
      icon = CloudOff;
      description = t('dataspace.review.loadError.networkDescription');
    }
    return (
      <EmptyState
        variant="flat"
        icon={icon}
        title={title}
        description={description}
      >
        {classified.kind !== 'gone' && (
          <Button
            variant="neutral"
            icon={RotateCw}
            loading={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {t('dataspace.review.errors.retry')}
          </Button>
        )}
      </EmptyState>
    );
  }

  if (query.isLoading || query.data === undefined) {
    return (
      <p className="flex items-center gap-2 text-[13px] text-gray-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('dataspace.review.dataPreview.loading')}
      </p>
    );
  }

  return <>{children(query.data)}</>;
}

// The team reviewer's Data tab: row count, size and a sample of up to ten
// rows, with each column's name and type in the header.
export function TeamReviewDataTab({
  query,
}: {
  query: PreviewQueryState<TeamReviewDataPreview>;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <PreviewState query={query}>
        {(preview) => (
          <>
            <DataStats
              preview={preview}
              rowsLabelKey="dataspace.review.dataPreview.rowsLabel"
            />
            <DataStatusNote preview={preview} />
            {preview.columns === null ? (
              <NoStructure />
            ) : preview.sampleRows === null ? (
              <>
                <ColumnChips columns={preview.columns} />
                {preview.columnsFromContract && (
                  <Note>
                    {t('dataspace.review.dataPreview.columnsFromContract')}
                  </Note>
                )}
              </>
            ) : preview.sampleRows.length === 0 ? (
              <>
                <ColumnChips columns={preview.columns} />
                <EmptyState
                  variant="flat"
                  icon={Database}
                  title={t('dataspace.review.dataPreview.emptySampleTitle')}
                  description={t(
                    'dataspace.review.dataPreview.emptySampleDescription'
                  )}
                />
              </>
            ) : (
              <>
                <SampleTable
                  columns={preview.columns}
                  rows={preview.sampleRows}
                />
                <Note>
                  {t('dataspace.teamApprovals.reviewModal.sampleNote', {
                    count: preview.sampleLimit,
                  })}
                </Note>
                {preview.masked && (
                  <Note>{t('dataspace.review.dataPreview.maskedNote')}</Note>
                )}
              </>
            )}
          </>
        )}
      </PreviewState>
    </div>
  );
}

// The organization reviewer's Data tab: record count, size and the columns
// with their types. No row value reaches this stage.
export function OrganizationReviewDataTab({
  query,
}: {
  query: PreviewQueryState<ReviewDataStructure>;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <PreviewState query={query}>
        {(preview) => (
          <>
            <DataStats
              preview={preview}
              rowsLabelKey="dataspace.review.dataPreview.recordsLabel"
            />
            <DataStatusNote preview={preview} />
            {preview.columns === null ? (
              <NoStructure />
            ) : (
              <>
                <ColumnChips columns={preview.columns} />
                {preview.columnsFromContract && (
                  <Note>
                    {t('dataspace.review.dataPreview.columnsFromContract')}
                  </Note>
                )}
              </>
            )}
            <Note>{t('dataspace.approvals.detailModal.schemaOnlyNote')}</Note>
          </>
        )}
      </PreviewState>
    </div>
  );
}
