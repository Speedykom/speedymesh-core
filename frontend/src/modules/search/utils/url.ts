import type { ParsedUrlQuery } from 'querystring';
import type { SearchHitType } from '../interface';
import { SEARCH_HIT_TYPES } from './grouping';

/** The state of the results page, carried in /search?q=... so a link can set it. */
export interface SearchUrlState {
  q: string;
  types: SearchHitType[];
  domain: string;
  tags: string[];
  owner: string;
  page: number;
}

const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? '';

const csv = (value: string | string[] | undefined): string[] =>
  first(value)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

const isHitType = (value: string): value is SearchHitType =>
  (SEARCH_HIT_TYPES as readonly string[]).includes(value);

/** The page state a query string describes; unknown types and bad pages are dropped. */
export const readSearchUrl = (query: ParsedUrlQuery): SearchUrlState => {
  const page = Number.parseInt(first(query.page), 10);
  return {
    q: first(query.q).trim(),
    types: csv(query.types).filter(isHitType),
    domain: first(query.domain).trim(),
    tags: csv(query.tags),
    owner: first(query.owner).trim(),
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
};

/** The query string for a page state, with nothing empty or default in it. */
export const writeSearchUrl = (
  state: SearchUrlState
): Record<string, string> => ({
  ...(state.q ? { q: state.q } : {}),
  ...(state.types.length ? { types: state.types.join(',') } : {}),
  ...(state.domain ? { domain: state.domain } : {}),
  ...(state.tags.length ? { tags: state.tags.join(',') } : {}),
  ...(state.owner ? { owner: state.owner } : {}),
  ...(state.page > 1 ? { page: String(state.page) } : {}),
});
