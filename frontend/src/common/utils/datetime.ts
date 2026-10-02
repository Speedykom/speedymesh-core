export function formatRelativeTime(
  isoString: string,
  locale = 'en-GB'
): string {
  const diff = (new Date(isoString).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 2592000) return rtf.format(Math.round(diff / 86400), 'day');
  return rtf.format(Math.round(diff / 2592000), 'month');
}

export function formatDateTime(iso?: string, locale = 'en-GB'): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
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
