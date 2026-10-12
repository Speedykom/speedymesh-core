import type { SearchHit } from '../interface';
import { searchHitActions } from './grouping';

/** What a Data Catalog card shows for one search hit. */
export interface CatalogHitCard {
  productId: string;
  name: string;
  purpose?: string;
  ownerName?: string;
  teamName?: string;
  domainName?: string;
  tagNames: string[];
  accessType?: string;
  /** Consumable: the card opens the product. */
  hasFullAccess: boolean;
  /** Discoverable: the lock, the preview and the request action. */
  viewOnly: boolean;
  /** The request action is offered only where the hit names its endpoint. */
  canRequestAccess: boolean;
}

/**
 * A data product hit as a catalogue card. Open, lock and request follow
 * searchHitActions, the same rule the palette uses. Fails closed: a hit of
 * another type, or one that is neither consumable nor discoverable, gives
 * no card at all.
 */
export const catalogCardFromHit = (hit: SearchHit): CatalogHitCard | null => {
  if (hit.type !== 'data_product') return null;
  if (hit.access !== 'consumable' && hit.access !== 'discoverable') return null;
  const actions = searchHitActions(hit);
  return {
    productId: hit.id,
    name: hit.title || hit.name,
    purpose: hit.snippet ?? undefined,
    ownerName: hit.owner?.name,
    teamName: hit.team?.name,
    domainName: hit.domain?.name,
    tagNames: hit.tags,
    accessType: hit.access_type ?? undefined,
    hasFullAccess: Boolean(actions.open),
    viewOnly: actions.locked,
    canRequestAccess: Boolean(actions.requestAccess),
  };
};

/**
 * The catalogue listing filters tags by id, the search and the URL by name.
 * A name no tag carries is left out rather than sent as an id.
 */
export const tagIdsForNames = (
  names: string[],
  tags: Array<{ id: string; name: string }>
): string[] =>
  names.flatMap((name) => {
    const tag = tags.find((candidate) => candidate.name === name);
    return tag ? [tag.id] : [];
  });
