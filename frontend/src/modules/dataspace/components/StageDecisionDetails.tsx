import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '@/common/utils/datetime';
import type { StageDecisionSummary } from '../interface';
import { ReviewerLabel } from './ReviewerLabel';

interface StageDecisionDetailsProps {
  title: string;
  decision: StageDecisionSummary;
  currentUserId: string | undefined;
  // What happened after this decision, when that is worth saying.
  note?: ReactNode;
}

// A decision already taken, read only: outcome, reason, who, when, and the
// revision it applies to. Who is a user ID (ADR §4); there are no display
// names on the review rows yet.
export function StageDecisionDetails({
  title,
  decision,
  currentUserId,
  note,
}: StageDecisionDetailsProps) {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === 'fr' ? 'fr-FR' : 'en-GB';

  return (
    <section
      aria-label={title}
      className="border border-gray-200 rounded-lg p-4 space-y-3"
    >
      <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
        {title}
      </p>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[13px]">
        <div>
          <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
            {t('dataspace.review.history.outcomeLabel')}
          </dt>
          <dd className="text-gray-800">
            {t(`dataspace.review.history.outcome.${decision.decision}`)}
          </dd>
        </div>
        <div>
          <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
            {t('dataspace.review.history.revisionLabel')}
          </dt>
          <dd className="text-gray-800">{decision.revision}</dd>
        </div>
        <div>
          <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
            {t('dataspace.review.history.decidedByLabel')}
          </dt>
          <dd className="text-gray-800">
            <ReviewerLabel
              userId={decision.decidedById}
              currentUserId={currentUserId}
            />
          </dd>
        </div>
        <div>
          <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
            {t('dataspace.review.history.decidedAtLabel')}
          </dt>
          <dd className="text-gray-800">
            {formatDateTime(decision.decidedAt, dateLocale)}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[12px] font-medium text-gray-500 mb-0.5">
            {t('dataspace.review.history.reasonLabel')}
          </dt>
          <dd className="text-gray-800 whitespace-pre-line">
            {decision.reason || t('dataspace.review.history.noReason')}
          </dd>
        </div>
      </dl>
      {note && <p className="text-[12.5px] text-gray-600">{note}</p>}
    </section>
  );
}
