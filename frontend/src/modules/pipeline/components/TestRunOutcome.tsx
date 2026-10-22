import { useTranslation } from 'react-i18next';
import InlineAlert from '@/common/components/ui/InlineAlert/InlineAlert';
import type { TestRunState } from '../interface';
import { failureKind, typeLabel } from '../utils/testRun';

interface TestRunOutcomeProps {
  state: TestRunState;
  /** Height of the rows box, in pixels. */
  maxHeight?: number;
}

/** A finished test run: why it failed, or its columns and first rows. */
export default function TestRunOutcome({
  state,
  maxHeight = 260,
}: TestRunOutcomeProps) {
  const { t } = useTranslation();

  if (state.status === 'failed') {
    return (
      <InlineAlert
        variant="error"
        message={
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">
              {t(`pipeline.testRun.failure.${failureKind(state.reason)}`)}
            </span>
            <span>{state.message}</span>
            {state.reason && (
              <span className="font-mono text-[11.5px] opacity-80">
                {state.reason}
              </span>
            )}
          </span>
        }
      />
    );
  }

  if (state.status === 'timed_out') {
    return <InlineAlert variant="warning" message={state.message} />;
  }

  if (state.status !== 'passed' || !state.columns) return null;
  const columns = state.columns;
  return (
    <div className="flex flex-col gap-2">
      <InlineAlert
        variant="success"
        message={
          (state.rowCount ?? 0) >= 20
            ? t('pipeline.testRun.passedFirst', {
                number: state.rows?.length ?? 0,
              })
            : t('pipeline.testRun.passedAll', {
                number: state.rowCount ?? 0,
              })
        }
      />
      <div
        className="overflow-auto rounded-lg border border-tremor-border"
        style={{ maxHeight: `${maxHeight}px` }}
      >
        <table className="w-full text-[12.5px]">
          <thead className="sticky top-0">
            <tr className="bg-surface-muted border-b border-tremor-border">
              {columns.map((column) => (
                <th
                  key={column.name}
                  className="text-left px-3 py-2 font-medium text-ink whitespace-nowrap align-top"
                >
                  <span className="block">{column.name}</span>
                  <span className="block font-mono text-[11px] font-normal text-tremor-content">
                    {t(`connections.columnType.${typeLabel(column.type)}`)}
                    {column.empty > 0 &&
                      ` · ${t('pipeline.testRun.empty', {
                        number: column.empty,
                      })}`}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(state.rows ?? []).map((row, index) => (
              <tr
                key={index}
                className="border-b border-tremor-border last:border-0"
              >
                {columns.map((column) => (
                  <td
                    key={column.name}
                    className="px-3 py-1.5 text-tremor-content whitespace-nowrap max-w-[240px] truncate"
                    title={String(row[column.name] ?? '')}
                  >
                    {row[column.name] === null ? '' : String(row[column.name])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
