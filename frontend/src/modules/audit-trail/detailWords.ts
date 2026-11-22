// The words the event detail shows for a detail the backend sends
// (audit_log/serializers.py EVENT_DETAIL_KEYS): its label, and its value in the
// viewer's language when it is a code the page knows.

type Translate = (key: string, options?: Record<string, unknown>) => string;
type Exists = { exists: (key: string) => boolean };

// The label a known code is shown with, or undefined for a code that has none.
function codeLabel(key: string, code: string, t: Translate, i18n: Exists) {
  const candidates = [
    `auditTrailModule.detail.values.${key}.${code}`,
    // Words the app already has for these codes.
    ...(key === 'access_type'
      ? [`accessType.${code === 'teamonly' ? 'teamOnly' : code}`]
      : []),
    ...(['role', 'invited_role', 'target_roles'].includes(key)
      ? [`roleLabels.${code}`]
      : []),
  ];
  const found = candidates.find((candidate) => i18n.exists(candidate));
  return found ? t(found) : undefined;
}

/**
 * How one detail reads: its label, and its value in words when the code is
 * one the page knows (an access type, a role, yes or no). A code the page has
 * no words for (a reason, a template's name) is shown as it is, as code.
 */
export function describeDetail(
  key: string,
  value: string | number | boolean,
  t: Translate,
  i18n: Exists
): { label: string; text: string; isCode: boolean } {
  const labelKey = `auditTrailModule.detail.keys.${key}`;
  const label = i18n.exists(labelKey) ? t(labelKey) : key.replace(/_/g, ' ');
  if (typeof value === 'boolean') {
    return {
      label,
      text: t(`auditTrailModule.detail.${value ? 'yes' : 'no'}`),
      isCode: false,
    };
  }
  if (typeof value === 'number') {
    return { label, text: String(value), isCode: false };
  }
  // A list arrives joined ("standard_user, data_analyst"): each code in it is
  // worded on its own.
  const codes = value.split(', ');
  const words = codes.map((code) => codeLabel(key, code, t, i18n));
  if (words.every((word) => word !== undefined)) {
    return { label, text: words.join(', '), isCode: false };
  }
  return { label, text: value, isCode: true };
}
