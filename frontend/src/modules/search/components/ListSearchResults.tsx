import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/common/components/ui/EmptyState';
import { FilterPanel } from '@/common/components/ui/FilterPanel';
import { InlineLoader } from '@/common/components/ui/PageLoader';
import Pagination from '@/common/components/ui/Pagination';
import { RequestAccessModal } from '@/modules/data-product/components/RequestAccessModal';
import type { SearchHit, SearchHitType } from '../interface';
import { useSearchQuery } from '../search';
import { facetOptions } from '../utils/facets';
import { groupSearchHits, searchHitActions } from '../utils/grouping';
import {
  activeListFilters,
  listFilterSections,
  listSearchStateForQuery,
  NO_LIST_FILTERS,
  type ListFilters,
} from '../utils/listSearch';
import { HIT_TYPE_ICONS } from './hitTypes';
import SearchResultGroups from './SearchResultGroups';

const PAGE_SIZE = 10;

interface ListSearchResultsProps {
  /** At least the minimum query length; the page decides when to search. */
  q: string;
  type: Exclude<SearchHitType, 'user'>;
  /** Only the products the caller or the caller's teams hold, decided by the server. */
  held?: boolean;
}

/**
 * A list page while its search box holds a query: the hits of the page's
 * type from GET /api/search/, the response facets in the portal's filter
 * panel, where each hit matched, and the pages. Open and request follow
 * searchHitActions, as in the palette.
 */
export default function ListSearchResults({
  q,
  type,
  held = false,
}: ListSearchResultsProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const idPrefix = useId();
  const [requestHit, setRequestHit] = useState<SearchHit | null>(null);

  // Filters and page belong to one query: a new query starts unfiltered on
  // page one, without first asking with the old filters.
  const [saved, setSaved] = useState({ q, filters: NO_LIST_FILTERS, page: 1 });
  const current = listSearchStateForQuery(saved, q);
  useEffect(() => {
    setSaved((previous) => listSearchStateForQuery(previous, q));
  }, [q]);
  const setFilters = (filters: ListFilters) =>
    setSaved({ q, filters, page: 1 });
  const setPage = (page: number) => setSaved({ ...current, page });

  const { currentData, isFetching, isError } = useSearchQuery({
    q,
    types: [type],
    ...current.filters,
    page: current.page,
    pageSize: PAGE_SIZE,
    held,
  });
  const ready = Boolean(currentData);
  const facets = currentData?.facets ?? null;
  const hits = currentData?.results ?? [];
  const total = currentData?.total ?? 0;
  const truncated = Boolean(currentData?.truncated);
  const groups = groupSearchHits(hits);

  const options = facets
    ? facetOptions(facets, { ...current.filters, types: [] }, () => '')
    : null;
  const sections = options
    ? listFilterSections(
        options,
        current.filters,
        {
          domain: t('search.facets.domain'),
          tags: t('search.facets.tags'),
          owner: t('search.facets.owner'),
        },
        setFilters
      )
    : [];
  const activeCount = activeListFilters(current.filters);

  const activate = (hit: SearchHit) => {
    const actions = searchHitActions(hit);
    if (actions.open) router.push(actions.open);
    else if (actions.requestAccess) setRequestHit(hit);
  };

  return (
    <div className="flex flex-col gap-4" aria-busy={isFetching}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-gray-500">
          {ready &&
            (!held && truncated
              ? // A truncated total is the bound plus one (501); a held total counts the held hits among the bounded ones.
                t('search.countTruncated', { count: total - 1 })
              : t('search.count', { count: total }))}
          {truncated && (
            <span className="block text-xs text-gray-400">
              {t('search.truncated')}
            </span>
          )}
        </p>
        {(sections.length > 0 || activeCount > 0) && (
          <FilterPanel
            label={t('search.facets.title')}
            clearLabel={t('search.facets.clear')}
            activeCount={activeCount}
            onClear={() => setFilters(NO_LIST_FILTERS)}
            sections={sections}
          />
        )}
      </div>

      {isError ? (
        <p className="py-10 text-center text-sm text-danger">
          {t('search.error')}
        </p>
      ) : !ready ? (
        <div className="flex justify-center py-10">
          <InlineLoader label={t('search.searching')} />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={HIT_TYPE_ICONS[type]}
          title={t('search.noResults', { query: q })}
          description={t('search.noResultsDesc')}
        />
      ) : (
        <div className="rounded-[16px] border border-tremor-border bg-white p-2">
          <SearchResultGroups
            groups={groups}
            idPrefix={idPrefix}
            ariaLabel={t('search.results')}
            activeKey={null}
            onActivate={activate}
            focusable
          />
        </div>
      )}

      <Pagination
        currentPage={current.page}
        pageSize={PAGE_SIZE}
        totalItems={total}
        onPageChange={setPage}
        isLoading={isFetching}
      />

      {requestHit && (
        <RequestAccessModal
          product={requestHit}
          onClose={() => setRequestHit(null)}
        />
      )}
    </div>
  );
}
