/**
 * The locale every date in the app is written in. SpeedyMesh offers English
 * and French, so a language code (`fr`, `fr-FR`, `en`) maps to one of the two;
 * anything else reads as English. English keeps the UK style (12 Oct 2026).
 */
export function dateLocale(language?: string): string {
  return language?.toLowerCase().startsWith('fr') ? 'fr-FR' : 'en-GB';
}

const MISSING = '—';

function toDate(value?: string | number | Date | null): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatRelativeTime(
  isoString: string,
  language = 'en-GB'
): string {
  const diff = (new Date(isoString).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(dateLocale(language), {
    numeric: 'auto',
  });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 2592000) return rtf.format(Math.round(diff / 86400), 'day');
  return rtf.format(Math.round(diff / 2592000), 'month');
}

/** A date without a time, for example "12 Oct 2026" or "12 oct. 2026". */
export function formatDate(
  value?: string | number | Date | null,
  language = 'en-GB'
): string {
  const date = toDate(value);
  if (!date) return MISSING;
  return date.toLocaleDateString(dateLocale(language), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** A date with its time, for example "12 Oct 2026, 09:30". */
export function formatDateTime(
  value?: string | number | Date | null,
  language = 'en-GB'
): string {
  const date = toDate(value);
  if (!date) return MISSING;
  return date.toLocaleString(dateLocale(language), {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** A time of day only, for example "09:30". */
export function formatTime(
  value?: string | number | Date | null,
  language = 'en-GB'
): string {
  const date = toDate(value);
  if (!date) return MISSING;
  return date.toLocaleTimeString(dateLocale(language), {
    hour: '2-digit',
    minute: '2-digit',
  });
}

const HUMANIZED_AGE =
  /^(a|an|\d+)\s+(second|minute|hour|day|week|month|year)s?(?:,.*)?\s+ago$/;

/**
 * Superset sends ages as English text ("2 days ago", "an hour ago") whatever
 * language the portal is in. This says the same thing in `locale`.
 *
 * English, and any text it does not recognise, is returned untouched, so a
 * change in Superset's wording shows the original text rather than nothing.
 */
export function localizeHumanizedAge(text: string, locale = 'en-GB'): string {
  if (locale.toLowerCase().startsWith('en')) return text;
  const value = text.trim().toLowerCase();
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (value === 'now' || value === 'just now') return rtf.format(0, 'second');
  const match = HUMANIZED_AGE.exec(value);
  if (!match) return text;
  const amount = match[1] === 'a' || match[1] === 'an' ? 1 : Number(match[1]);
  return rtf.format(-amount, match[2] as Intl.RelativeTimeFormatUnit);
}

// The viewer's time zone, as an IANA name ("Africa/Nairobi"), sent with stats
// so "Today" is the viewer's calendar day, the one the lists group events by.
// Undefined when the browser does not say.
export function viewerTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
