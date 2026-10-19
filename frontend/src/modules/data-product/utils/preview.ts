/**
 * Whether a data product's public preview is on. The preview is only for public
 * products: it lets visitors without access see the first rows before they ask
 * for it, so it means nothing on a team only or private product. The creation
 * wizard clears it when the product is not public, and the edit form does the
 * same, so a saved product never carries a preview that cannot be seen.
 */
export function previewSetting(
  accessType: string | null | undefined,
  enabled: boolean | null | undefined
): boolean {
  return accessType === 'public' && enabled === true;
}

/** Whether the preview can be switched on for a product with this access type. */
export function canOfferPreview(
  accessType: string | null | undefined
): boolean {
  return accessType === 'public';
}
