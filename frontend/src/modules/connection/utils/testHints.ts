// A failed test says what went wrong in the server's own words. This adds one
// short line on what to try, picked from the kind of failure. It never replaces
// the server's message, and a failure it does not recognise gets no hint.
export type TestHint =
  | 'unreachable'
  | 'credentials'
  | 'redirect'
  | 'wrongKind'
  | 'serverError';

const RULES: Array<[RegExp, TestHint]> = [
  [
    /rejected the username|refused the sign-in|http (401|403)\b/i,
    'credentials',
  ],
  [/redirect/i, 'redirect'],
  [
    /could not reach|did not answer within|did not arrive within/i,
    'unreachable',
  ],
  [
    /not like a dhis2|not with json|capabilitystatement|not with a fhir/i,
    'wrongKind',
  ],
  [/http [45]\d\d\b/i, 'serverError'],
];

export function testHintFor(message: string | undefined): TestHint | null {
  if (!message) return null;
  const match = RULES.find(([pattern]) => pattern.test(message));
  return match ? match[1] : null;
}

/** "play.dhis2.org" from "https://play.dhis2.org/dev/", for a suggested name. */
export function hostOf(value: string | undefined): string | null {
  const text = (value ?? '').trim();
  if (!text) return null;
  try {
    const host = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`)
      .hostname;
    return host.includes('.') ? host.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

/** What the person typed, tidied: spaces removed, and https:// added when no scheme was given. */
export function tidyAddress(value: string | undefined): string {
  const text = (value ?? '').trim();
  if (!text) return '';
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
}

/** Whether a tidied address is a web address (http or https, with a host). */
export function looksLikeAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && url.hostname.length > 0;
  } catch {
    return false;
  }
}
