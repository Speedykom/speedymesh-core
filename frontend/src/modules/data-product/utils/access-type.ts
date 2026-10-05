/**
 * The three access types of a data product and how each one is shown: the label
 * (the same translated text as the Access Type filter on the My Data Products
 * page) and the colors of its badge. One place, so the cards and the product
 * page cannot drift apart.
 *
 * Private is gray, not red: red reads as a warning, and a private product is
 * not a problem.
 */
export type AccessType = 'public' | 'teamonly' | 'private';

export type AccessTypeSettings = {
  /** Translation key of the label. */
  labelKey: string;
  /** Tailwind classes of the badge: background, text and border. */
  badgeClass: string;
};

export const ACCESS_TYPES: Record<AccessType, AccessTypeSettings> = {
  public: {
    labelKey: 'dataProduct.list.public',
    badgeClass: 'bg-green-50 text-green-700 border-green-200',
  },
  teamonly: {
    labelKey: 'dataProduct.list.teamOnly',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  private: {
    labelKey: 'dataProduct.list.private',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
  },
};

/** The access type named by a data product's `access_type`, or null for anything else. */
export function parseAccessType(
  value: string | null | undefined
): AccessType | null {
  return typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ACCESS_TYPES, value)
    ? (value as AccessType)
    : null;
}
