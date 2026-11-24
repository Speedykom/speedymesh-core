import { useTranslation } from 'react-i18next';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { ComplianceText } from './ComplianceText';
import type { LatestValidation } from '../../interface';
import { complianceLine } from '../../utils/quality';

// The status as a dot before the score, in the quality tab's colours: a red
// "Failed" badge on a 90% product would hide how close it is (RFC 0007).
const RESULT_DOT: Record<string, string> = {
  passed: 'bg-emerald-500',
  failed: 'bg-red-500',
  error: 'bg-amber-500',
  warning: 'bg-amber-500',
};

/**
 * A product's latest quality, the same wherever a consumer meets the product:
 * the score on the first line and when it was checked on the second, or
 * "No validation result yet" when it never was (not shown as failing). It is
 * information only and never stops anything (RFC 0007).
 */
export function QualityLine({
  latestValidation,
  testId,
}: {
  latestValidation: LatestValidation | null;
  testId?: string;
}) {
  const { t } = useTranslation();
  const { formatRelativeTime } = useDateFormat();

  if (latestValidation === null) {
    return (
      <span className="text-muted" data-testid={testId}>
        {t('dataCatalog.noValidationYet')}
      </span>
    );
  }

  const line = complianceLine(latestValidation);
  const resultLabel = t(
    `dataProductDetails.quality.status.${latestValidation.result}`,
    { defaultValue: latestValidation.result }
  );

  return (
    // Opts out of a parent's truncate so a longer French line wraps instead of
    // being cut; the dot stays on line one.
    <span
      className="flex items-start gap-1.5 min-w-0 whitespace-normal"
      data-testid={testId}
    >
      <span
        className={`w-1.5 h-1.5 mt-[0.55em] rounded-full shrink-0 ${
          RESULT_DOT[latestValidation.result] ?? 'bg-gray-400'
        }`}
        title={resultLabel}
        aria-hidden="true"
      />
      <span className="min-w-0 break-words">
        <span className="block">
          <span className="sr-only">{resultLabel}: </span>
          {line ? <ComplianceText line={line} compact /> : resultLabel}
        </span>
        {/* How fresh the score is, always on its own line so every validated
            product has the same shape. */}
        {latestValidation.timestamp_end && (
          <span className="block text-[12px] font-normal text-muted">
            {/* Two lines on screen, one sentence when read aloud. */}
            <span className="sr-only"> · </span>
            {t('dataCatalog.checkedWhen', {
              when: formatRelativeTime(latestValidation.timestamp_end),
            })}
          </span>
        )}
      </span>
    </span>
  );
}
