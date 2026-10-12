import { useTranslation } from 'react-i18next';
import { Status } from '@/common/components/ui/Status';
import type { SearchHit } from '../interface';
import { searchHitActions } from '../utils/grouping';
import { HIT_TYPE_ICONS } from './hitTypes';
import HitMatchLine from './HitMatchLine';

/** One hit: type icon, name, owner, team, domain, match, tags, lock and action. */
export default function SearchHitRow({ hit }: { hit: SearchHit }) {
  const { t } = useTranslation();
  const Icon = HIT_TYPE_ICONS[hit.type];
  const { requestAccess, locked } = searchHitActions(hit);
  const meta = [
    hit.parent_organization?.name,
    hit.owner?.name,
    hit.team?.name,
    hit.domain?.name,
    hit.member_count == null
      ? null
      : t('search.memberCount', { count: hit.member_count }),
  ].filter(Boolean);

  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-gray-900">
            {hit.title || hit.name}
          </span>
          {locked && <Status status="locked" label={t('search.locked')} />}
        </div>
        {meta.length > 0 && (
          <p className="mt-0.5 truncate text-xs text-gray-500">
            {meta.join(' · ')}
          </p>
        )}
        <HitMatchLine hit={hit} />
        {hit.tags.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {hit.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      {requestAccess && (
        <span className="flex-shrink-0 self-center whitespace-nowrap rounded-md border border-primary/30 px-2 py-1 text-xs font-medium text-primary">
          {t('search.requestAccess')}
        </span>
      )}
    </div>
  );
}
