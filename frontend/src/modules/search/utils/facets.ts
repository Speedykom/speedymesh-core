import type { SearchFacets, SearchHitType } from '../interface';
import { SEARCH_HIT_TYPES } from './grouping';
import type { SearchUrlState } from './url';

export type FacetFilters = Pick<
  SearchUrlState,
  'types' | 'domain' | 'tags' | 'owner'
>;

export interface FacetOption {
  /** What the filter submits to the endpoint. */
  value: string;
  /** What the sidebar shows. */
  label: string;
  count: number;
}

export interface FacetOptions {
  types: FacetOption[];
  domain: FacetOption[];
  tags: FacetOption[];
  owner: FacetOption[];
}

/**
 * The response facets as filter options. A type is submitted by its id and
 * shown only while it is counted or selected; a domain by its id; a tag by
 * its name; an owner by the username the endpoint resolves, shown by display
 * name. Everything else in the response (ids of owners, for one) stays out.
 */
export const facetOptions = (
  facets: SearchFacets,
  filters: FacetFilters,
  typeLabel: (type: SearchHitType) => string
): FacetOptions => ({
  types: SEARCH_HIT_TYPES.filter(
    (type) => (facets.type[type] ?? 0) > 0 || filters.types.includes(type)
  ).map((type) => ({
    value: type,
    label: typeLabel(type),
    count: facets.type[type] ?? 0,
  })),
  domain: facets.domain.map((domain) => ({
    value: domain.id,
    label: domain.name,
    count: domain.count,
  })),
  tags: facets.tags.map((tag) => ({
    value: tag.value,
    label: tag.value,
    count: tag.count,
  })),
  owner: facets.owner.map((owner) => ({
    value: owner.username,
    label: owner.name,
    count: owner.count,
  })),
});
