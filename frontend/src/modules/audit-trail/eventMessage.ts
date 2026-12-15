// The words an audit event is shown with: a short title ("Pipeline Created")
// and a sentence naming who did what ("Lukas Weber created the pipeline ...").
// Both live under homeDashboard.eventType.<EVENT_TYPE>.{title,message}, in
// English and French, so the home dashboard and this page share them.

import type { AuditLogRow } from '@/common/redux/auditLogApi';
import { wordsKey } from '@/common/utils/eventWords';

type Translate = (key: string, options?: Record<string, unknown>) => string;
type Exists = { exists: (key: string) => boolean };

// Only the template placeholders the event messages use. Never spread a row's
// params into t() as they are: an i18next reserved option name (lng, count,
// context, defaultValue, ...) among them could silently change how the message
// resolves. The backend already sends only what a message needs
// (EVENT_MESSAGE_PARAMS in audit_log/serializers.py); this is the second guard.
export const EVENT_MESSAGE_PLACEHOLDER_KEYS = [
  'actor',
  'target',
  'requester',
  'teamName',
  'organizationName',
  'invitedEmail',
  'invitedRole',
  'productName',
  'resourceName',
  'pipelineName',
  'contractName',
  'roleName',
  'backupDate',
  'connectionName',
  'clientName',
] as const;

// Placeholders the page works out itself from the ones above, rather than
// taking from the backend. A sentence that needs one and does not get it is
// not shown, as for the ones above.
export const DERIVED_PLACEHOLDER_KEYS = ['invitedAs'] as const;

// Words that stay in capitals when an event code is turned into a name.
const EVENT_NAME_ACRONYMS = new Set(['mcp']);

// The last resort for an event with no title: the code read as words, so
// "ACCESS_REQUEST_APPROVED" shows as "Access request approved".
export function eventCodeToWords(eventType: string) {
  const words = eventType
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => (EVENT_NAME_ACRONYMS.has(word) ? word.toUpperCase() : word));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function pickMessagePlaceholders(
  params: Record<string, unknown> | undefined,
  t: Translate,
  i18n: Exists
) {
  const picked: Record<string, unknown> = {};
  for (const key of EVENT_MESSAGE_PLACEHOLDER_KEYS) {
    const value = params?.[key];
    // An empty value is treated as a missing one: the sentence is not shown
    // with a blank or "null" where a name should be (see eventMessage).
    if (value !== undefined && value !== null && value !== '') {
      picked[key] = value;
    }
  }
  // The backend leaves out a person Keycloak does not know. Say so in words
  // instead of leaving a hole in the sentence.
  picked.actor ??= t('auditTrailModule.unknownActor');
  picked.target ??= t('auditTrailModule.unknownPerson');
  picked.requester ??= t('auditTrailModule.unknownPerson');
  // An invitation carries the role as an id ("team_admin"). The sentence takes
  // it with its "as", worded whole by each language: French writes "en tant
  // qu'administrateur" before a vowel and "en tant que super administrateur"
  // before a consonant.
  const role = picked.invitedRole;
  if (typeof role === 'string') {
    const asKey = `auditTrailModule.invitedAs.${role}`;
    picked.invitedAs = i18n.exists(asKey)
      ? t(asKey)
      : t('auditTrailModule.invitedAs.other', { role });
  }
  return picked;
}

// The event's title, or its code read as words when it has none.
export function eventTitle(
  eventType: string,
  t: Translate,
  i18n: Exists,
  params?: Record<string, unknown>
): string {
  const key = wordsKey(eventType, 'title', params);
  return i18n.exists(key) ? t(key) : eventCodeToWords(eventType);
}

// A placeholder i18next could not fill stays in the text as it is written.
function leftPlaceholder(text: string, name: string) {
  return new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(text);
}

// The event's sentence, or null when it has none. The app's missing-key
// handler (src/i18n.ts) ignores a default value and shows the key or a
// "missing" marker, so ask first.
//
// It is also null when the event does not carry a value its sentence needs (an
// event recorded before its name was stored, or under another key): the page
// then shows the title alone rather than "{{productName}}".
export function eventMessage(
  row: Pick<AuditLogRow, 'event_type' | 'message_params'>,
  t: Translate,
  i18n: Exists
): string | null {
  const key = wordsKey(row.event_type, 'message', row.message_params);
  if (!i18n.exists(key)) return null;
  const placeholders = pickMessagePlaceholders(row.message_params, t, i18n);
  const sentence = t(key, placeholders);
  const unfilled = [
    ...EVENT_MESSAGE_PLACEHOLDER_KEYS,
    ...DERIVED_PLACEHOLDER_KEYS,
  ].some((name) => !(name in placeholders) && leftPlaceholder(sentence, name));
  return unfilled ? null : sentence;
}
