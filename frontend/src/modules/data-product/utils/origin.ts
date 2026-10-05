/**
 * Where a user opened a data product page from, as passed in the `from`
 * address parameter. It decides the Back button's label and destination and
 * the middle step of the breadcrumbs, so a product opened from the Data
 * Catalog is not presented as one of "My Data Products".
 */
export type DataProductOrigin = 'catalog' | 'home' | 'my-data-products';

type OriginSettings = {
  /** Where Back goes. */
  href: string;
  /** Translation key of the Back button's label. */
  backLabelKey: string;
  /** Translation key and link of the breadcrumb step for that place, if any
   *  (Home is already the first step, so it adds none). */
  crumb: { labelKey: string; href: string } | null;
};

export const DATA_PRODUCT_ORIGINS: Record<DataProductOrigin, OriginSettings> = {
  catalog: {
    href: '/data-catalog',
    backLabelKey: 'dataProduct.backToCatalog',
    crumb: { labelKey: 'menu.dataCatalog', href: '/data-catalog' },
  },
  home: {
    href: '/home/dashboard',
    backLabelKey: 'dataProduct.backToHome',
    crumb: null,
  },
  'my-data-products': {
    href: '/data-products',
    backLabelKey: 'dataProduct.backTitle',
    crumb: { labelKey: 'menu.dataProducts', href: '/data-products' },
  },
};

/** The origin named by a `from` parameter, or null when it names none we know. */
export function parseDataProductOrigin(
  from: string | string[] | undefined
): DataProductOrigin | null {
  const value = Array.isArray(from) ? from[0] : from;
  return value !== undefined &&
    Object.prototype.hasOwnProperty.call(DATA_PRODUCT_ORIGINS, value)
    ? (value as DataProductOrigin)
    : null;
}
