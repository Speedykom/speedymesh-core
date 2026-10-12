import type { DiscoverHit } from '../interface';

export interface ProductDomainGroup {
  id: string;
  name: string;
  products: DiscoverHit[];
}

/** Group products in their server order; named domains first, unassigned last. */
export const groupProductsByDomain = (
  hits: DiscoverHit[],
  unassignedLabel: string
): ProductDomainGroup[] => {
  const groups = new Map<string, ProductDomainGroup>();
  for (const hit of hits) {
    if (hit.type !== 'data_product') continue;
    const id = hit.domain?.id ?? '';
    const group = groups.get(id) ?? {
      id,
      name: hit.domain?.name ?? unassignedLabel,
      products: [],
    };
    group.products.push(hit);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (!a.id) return 1;
    if (!b.id) return -1;
    return a.name.localeCompare(b.name);
  });
};
