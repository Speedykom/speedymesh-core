import { useTranslation } from 'react-i18next';

interface ReviewerLabelProps {
  userId: string;
  name: string | null;
  currentUserId: string | undefined;
}

// Who someone is on the review screens. The viewer reads as "You", matched by
// user ID, never by name (ADR §4); anyone else shows their name, or "Unknown
// user" when the API has none. The ID stays in the tooltip for support.
export function ReviewerLabel({
  userId,
  name,
  currentUserId,
}: ReviewerLabelProps) {
  const { t } = useTranslation();
  if (currentUserId && userId === currentUserId) {
    return <span>{t('dataspace.review.you')}</span>;
  }
  return (
    <span className="break-words" title={userId || undefined}>
      {name || t('dataspace.review.unknownUser')}
    </span>
  );
}
