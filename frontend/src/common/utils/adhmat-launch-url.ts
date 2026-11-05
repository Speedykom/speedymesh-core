/**
 * The portal's entry to the external ADHMAT app (SPEED-1623). A convenience
 * link, never an authorisation: ADHMAT checks the caller's roles and tenant on
 * every request. Shown only when the deployment switched ADHMAT on and named
 * one exact origin; any other value hides the entry rather than linking
 * somewhere unexpected.
 */
const ORIGIN =
  /^(https:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?|http:\/\/(localhost|127\.0\.0\.1)(:[0-9]{1,5})?)$/;

/** ADHMAT's /launch page signs the user in straight away (same realm, no second password). */
export function adhmatLaunchUrl(
  enabled: string | undefined,
  origin: string | undefined
): string | null {
  if (enabled !== '1' || !origin || !ORIGIN.test(origin)) return null;
  // The shape check alone lets through what no browser opens (port 65536,
  // host 999.999.999.999): the URL parser must read back the same origin.
  try {
    if (new URL(origin).origin !== origin) return null;
  } catch {
    return null;
  }
  return `${origin}/launch`;
}
