import type { FilterSection } from '@/common/components/ui/FilterPanel';
import type { FacetFilters, FacetOptions } from './facets';

/** A list page searches one type, so its filters leave the type out. */
export type ListFilters = Omit<FacetFilters, 'types'>;

export const NO_LIST_FILTERS: ListFilters = { domain: '', tags: [], owner: '' };

export interface ListSearchState {
  q: string;
  filters: ListFilters;
  page: number;
}

/** Trim list input before either search path receives it. */
export const normalizeListQuery = (value: string): string => value.trim();

/**
 * The refresh a list hands to its create dialog. While a query is active the
 * legacy listing query is skipped and cannot be refetched, so the dialog gets a
 * no-op; the mutation's cache invalidation refreshes the listing once the
 * search is cleared.
 */
export const listingRefetch = (
  searching: boolean,
  refetch: () => unknown
): (() => void) => (searching ? () => undefined : () => void refetch());

/** Keep state for the current query only; every new query starts clean. */
export const listSearchStateForQuery = (
  state: ListSearchState,
  q: string
): ListSearchState =>
  state.q === q ? state : { q, filters: NO_LIST_FILTERS, page: 1 };

export const activeListFilters = (filters: ListFilters): number =>
  (filters.domain ? 1 : 0) + filters.tags.length + (filters.owner ? 1 : 0);

export interface ListFilterLabels {
  domain: string;
  tags: string;
  owner: string;
}

/**
 * The response facets as sections of the portal's filter panel, the one
 * every list page already uses: the domain and the owner as radio lists
 * (choosing the selected one again clears it), the tags as chips that take
 * several. A facet the answer does not count is left out.
 */
export const listFilterSections = (
  options: Pick<FacetOptions, 'domain' | 'tags' | 'owner'>,
  filters: ListFilters,
  labels: ListFilterLabels,
  onChange: (filters: ListFilters) => void
): FilterSection[] => {
  const sections: FilterSection[] = [];
  if (options.domain.length) {
    sections.push({
      type: 'radio-list',
      label: labels.domain,
      value: filters.domain,
      onChange: (value) =>
        onChange({
          ...filters,
          domain: value === filters.domain ? '' : value,
        }),
      options: options.domain,
    });
  }
  if (options.tags.length) {
    sections.push({
      type: 'chip-group-multi',
      label: labels.tags,
      value: filters.tags,
      onChange: (tags) => onChange({ ...filters, tags }),
      options: options.tags,
    });
  }
  if (options.owner.length) {
    sections.push({
      type: 'radio-list',
      label: labels.owner,
      value: filters.owner,
      onChange: (value) =>
        onChange({ ...filters, owner: value === filters.owner ? '' : value }),
      options: options.owner,
    });
  }
  return sections;
};
