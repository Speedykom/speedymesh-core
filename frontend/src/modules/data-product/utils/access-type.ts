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

/**
 * What a product made in a creation flow starts as: the narrowest type, so a
 * product only becomes public when the user picks it. Access can be widened
 * later but never narrowed, so the safe choice is the one to start from.
 */
export const DEFAULT_NEW_ACCESS_TYPE: AccessType = 'private';

/** The access type named by a data product's `access_type`, or null for anything else. */
export function parseAccessType(
  value: string | null | undefined
): AccessType | null {
  return typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ACCESS_TYPES, value)
    ? (value as AccessType)
    : null;
}

/**
 * How far a product is shown, narrowest first. A product can only move to a wider
 * access type: the backend refuses public to anything else, and team only to
 * private (data_product/views.py, "Access type transition guards"). Keep the two
 * in step.
 */
const REACH: Record<AccessType, number> = {
  private: 0,
  teamonly: 1,
  public: 2,
};

/** Why an access type is not on offer, as a translation key. */
export type UnavailableReason = {
  /** Translation key of the sentence shown under the option. */
  reasonKey: string;
};

/**
 * Whether a product that is `current` may be saved as `option`. A product with no
 * recognised access type yet (older records) may take any of the three.
 */
export function accessTypeOption(
  current: AccessType | null,
  option: AccessType
): { available: true } | ({ available: false } & UnavailableReason) {
  if (current === null || REACH[option] >= REACH[current]) {
    return { available: true };
  }
  return {
    available: false,
    reasonKey:
      current === 'public'
        ? 'dataProduct.edit.accessType.reason.fromPublic'
        : 'dataProduct.edit.accessType.reason.fromTeamOnly',
  };
}

/**
 * Whether saving `next` on a product that is `current` makes it visible to more
 * people. That is the change that cannot be undone, so it is the one that asks for
 * a confirmation first.
 */
export function widensAccess(
  current: AccessType | null,
  next: AccessType | null
): boolean {
  return current !== null && next !== null && REACH[next] > REACH[current];
}

/**
 * The access type an arrow key moves to: the next one in `order` (or the previous
 * one for -1) that `isOpen`, wrapping around. Types that are not on offer are
 * skipped, like native radio buttons skip disabled ones. Null when none is open.
 */
export function stepAccessType(
  order: AccessType[],
  from: AccessType | null,
  step: 1 | -1,
  isOpen: (type: AccessType) => boolean
): AccessType | null {
  const count = order.length;
  const start = from === null ? (step === 1 ? -1 : count) : order.indexOf(from);
  for (let taken = 1; taken <= count; taken++) {
    const candidate = order[(((start + step * taken) % count) + count) % count];
    if (isOpen(candidate)) return candidate;
  }
  return null;
}
