import { useTranslation } from 'react-i18next';
import type { SearchHit } from '../interface';
import { hitMatch, MATCH_FIELD_LABEL_KEYS } from '../utils/match';

/** "Matched in column: cases": shows that the search looked past the name. */
export default function HitMatchLine({ hit }: { hit: SearchHit }) {
  const { t } = useTranslation();
  const match = hitMatch(hit);
  if (!match) return null;
  return (
    <p className="mt-0.5 truncate text-xs text-gray-500">
      {t('search.match.in', { field: t(MATCH_FIELD_LABEL_KEYS[match.field]) })}{' '}
      <span className="font-medium text-gray-700">{match.value}</span>
    </p>
  );
}
