import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/common/utils';
import type { SearchHit } from '../interface';
import { searchHitActions, type SearchHitGroup } from '../utils/grouping';
import { HIT_TYPE_ICONS, HIT_TYPE_LABEL_KEYS, hitKey } from './hitTypes';
import SearchHitRow from './SearchHitRow';

export const optionId = (idPrefix: string, hit: SearchHit) =>
  `${idPrefix}-${hit.type}-${hit.id}`;

interface SearchResultGroupsProps {
  groups: SearchHitGroup[];
  idPrefix: string;
  ariaLabel: string;
  /** The highlighted hit, as hitKey() names it. */
  activeKey: string | null;
  /** The hit's primary action: open a consumable hit, request a discoverable one. */
  onActivate: (hit: SearchHit) => void;
  onPointer?: (key: string) => void;
  /**
   * In a palette the input keeps the focus and the arrows move the highlight.
   * On a page every actionable hit is reachable with Tab and Enter instead.
   */
  focusable?: boolean;
}

/** Hits grouped by type, each group with its icon, label and count. */
export default function SearchResultGroups({
  groups,
  idPrefix,
  ariaLabel,
  activeKey,
  onActivate,
  onPointer,
  focusable = false,
}: SearchResultGroupsProps) {
  const { t } = useTranslation();

  return (
    <div role="listbox" id={`${idPrefix}-listbox`} aria-label={ariaLabel}>
      {groups.map((group) => {
        const Icon = HIT_TYPE_ICONS[group.type];
        const headingId = `${idPrefix}-group-${group.type}`;
        return (
          <div key={group.type} role="group" aria-labelledby={headingId}>
            <div
              id={headingId}
              className="flex items-center gap-1.5 px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-gray-400"
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {t(HIT_TYPE_LABEL_KEYS[group.type])}
              <span className="font-normal">({group.hits.length})</span>
            </div>
            {group.hits.map((hit) => {
              const key = hitKey(hit);
              const actions = searchHitActions(hit);
              const actionable = Boolean(actions.open || actions.requestAccess);
              const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
                if (event.key === 'Enter' && actionable) {
                  event.preventDefault();
                  onActivate(hit);
                }
              };
              return (
                <div
                  key={key}
                  id={optionId(idPrefix, hit)}
                  role="option"
                  aria-selected={activeKey === key}
                  aria-disabled={actionable ? undefined : true}
                  tabIndex={focusable && actionable ? 0 : -1}
                  onClick={() => actionable && onActivate(hit)}
                  onKeyDown={focusable ? onKeyDown : undefined}
                  onMouseMove={() => onPointer?.(key)}
                  className={cn(
                    'rounded-lg px-3 py-2 outline-none transition-colors',
                    actionable ? 'cursor-pointer' : 'cursor-default opacity-70',
                    activeKey === key
                      ? 'bg-primary-50'
                      : 'hover:bg-gray-50 focus-visible:bg-gray-50'
                  )}
                >
                  <SearchHitRow hit={hit} />
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
