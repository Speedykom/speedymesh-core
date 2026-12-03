// When the publish wizard has no product to offer, it sends the person to the
// data products page to create one (?from=dataspace-publish). Once a product
// is created there, they come back to My shares with the wizard open
// (?share=1), where the new product is listed if it can be shared.
//
// Only this fixed value is accepted, and it maps to a fixed path, so the
// address can't send anyone elsewhere.

export const SHARE_FROM = 'dataspace-publish';

export const CREATE_PRODUCT_TO_SHARE_HREF = `/data-products?from=${SHARE_FROM}`;

export const MY_SHARES_HREF = '/dataspace/publications';

export const SHARE_AGAIN_HREF = `${MY_SHARES_HREF}?share=1`;

export function cameToCreateAProductToShare(from: unknown): boolean {
  return from === SHARE_FROM;
}
