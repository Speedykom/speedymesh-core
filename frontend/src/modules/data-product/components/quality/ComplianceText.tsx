import { useTranslation } from 'react-i18next';
import type { ComplianceLine } from '@/modules/data-product/utils/quality';

/** The sentence every screen uses for a run's compliance, so the product page
 * and the catalogue word it the same way. The product page reads it in full
 * ("9 of 10 checks passed · 90%"); a catalogue card, compared side by side
 * with others, leads with the percentage and stays short ("90% · 9 of 10
 * checks"). */
export function ComplianceText({
  line,
  compact = false,
}: {
  line: ComplianceLine;
  compact?: boolean;
}) {
  const { t } = useTranslation();

  if (line.kind === 'none') {
    return (
      <>
        {compact
          ? t('dataProductDetails.quality.noScoreShort')
          : t('dataProductDetails.quality.noScore')}
      </>
    );
  }
  // `count` picks the singular for one check: "1 of 1 check passed".
  const counts = {
    count: line.ran,
    passed: line.passed,
    ran: line.ran,
    score: line.score,
  };
  return (
    <>
      {compact
        ? t('dataProductDetails.quality.scoreLineShort', counts)
        : t('dataProductDetails.quality.scoreLine', counts)}
      {line.notRun > 0 && (
        <span className="font-normal text-muted">
          {' · '}
          {/* Wraps as one piece: "2" never ends a line without "not run". */}
          <span className="whitespace-nowrap">
            {compact
              ? t('dataProductDetails.quality.notRunShort', {
                  count: line.notRun,
                })
              : t('dataProductDetails.quality.notRun', {
                  count: line.notRun,
                })}
          </span>
        </span>
      )}
    </>
  );
}
