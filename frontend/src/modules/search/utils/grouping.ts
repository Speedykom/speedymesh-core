import type { SearchHit, SearchHitType } from '../interface';

/** Display order of the result groups, the way DataHub lists its entity types. */
export const SEARCH_HIT_TYPES: readonly SearchHitType[] = [
  'data_product',
  'dashboard',
  'chart',
  'pipeline',
  'data_contract',
  'user',
  'organization',
  'team',
];

export interface SearchHitGroup {
  type: SearchHitType;
  hits: SearchHit[];
}

/**
 * Hits by type, in SEARCH_HIT_TYPES order, keeping the server's order inside
 * a group. Empty groups are left out; a hit of a type this build does not
 * know is dropped rather than shown without an icon or a label.
 */
export const groupSearchHits = (hits: SearchHit[]): SearchHitGroup[] =>
  SEARCH_HIT_TYPES.map((type) => ({
    type,
    hits: hits.filter((hit) => hit.type === type),
  })).filter((group) => group.hits.length > 0);

export interface SearchHitActions {
  /** The portal route a consumable hit or caller-visible person profile opens. */
  open: string | null;
  /** The endpoint a discoverable product is requested at. */
  requestAccess: string | null;
  /** A discoverable hit carries the lock badge. */
  locked: boolean;
}

/**
 * What a hit lets the caller do. Fails closed: consumable objects and the
 * backend-authorized person profile open, only a discoverable product is
 * requested, and anything else does nothing.
 */
export const searchHitActions = (hit: SearchHit): SearchHitActions => {
  if (hit.access === 'consumable') {
    return { open: hit.actions.open, requestAccess: null, locked: false };
  }
  if (hit.type === 'user' && hit.access === 'discoverable') {
    return {
      open: hit.actions.open,
      requestAccess: null,
      locked: !hit.actions.open,
    };
  }
  if (hit.access === 'discoverable') {
    return {
      open: null,
      requestAccess: hit.actions.request_access,
      locked: true,
    };
  }
  return { open: null, requestAccess: null, locked: true };
};
