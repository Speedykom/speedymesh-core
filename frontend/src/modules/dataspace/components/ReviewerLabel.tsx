import { useTranslation } from 'react-i18next';

interface ReviewerLabelProps {
  userId: string;
  currentUserId: string | undefined;
}

// The review API names people by user ID only. The viewer reads as "You";
// anyone else shows their ID until the API carries a display name.
export function ReviewerLabel({ userId, currentUserId }: ReviewerLabelProps) {
  const { t } = useTranslation();
  if (currentUserId && userId === currentUserId) {
    return <span>{t('dataspace.review.you')}</span>;
  }
  return (
    <span className="font-mono text-[12px] break-all" title={userId}>
      {userId}
    </span>
  );
}
