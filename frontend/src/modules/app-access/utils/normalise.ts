import type { AppMember, RoleGrant, RoleOption } from '../interface';

/**
 * ADHMAT's answers, read defensively: a list or a page with `results`, a name
 * that may be missing. Anything that is not the expected shape is dropped, so
 * a change on the app's side shows as an empty list, never as a crash.
 */
const list = (value: unknown): unknown[] => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') {
    const inner = (value as Record<string, unknown>).results;
    if (Array.isArray(inner)) return inner;
    const roles = (value as Record<string, unknown>).roles;
    if (Array.isArray(roles)) return roles;
  }
  return [];
};

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;

export const normaliseGrants = (value: unknown): RoleGrant[] =>
  list(value).flatMap((item) => {
    const row = item as Record<string, unknown>;
    const subject = text(row?.subject);
    const role = text(row?.role);
    return typeof row?.id === 'number' && subject && role
      ? [{ id: row.id, subject, role, name: text(row.name) ?? null }]
      : [];
  });

export const normaliseRoles = (value: unknown): RoleOption[] =>
  list(value).flatMap((item) => {
    const row = item as Record<string, unknown>;
    const id = text(row?.id) ?? text(row?.role) ?? text(row?.code);
    if (!id) return [];
    const label = row.label;
    const fromObject =
      label && typeof label === 'object'
        ? (label as Record<string, unknown>)
        : undefined;
    const labels = {
      en: text(fromObject?.en) ?? text(row.label_en) ?? text(label),
      fr: text(fromObject?.fr) ?? text(row.label_fr),
    };
    return [{ id, labels }];
  });

export const normaliseMembers = (value: unknown): AppMember[] =>
  list(value).flatMap((item) => {
    const row = item as Record<string, unknown>;
    const id = text(row?.id);
    return id ? [{ id, name: text(row.name) ?? id }] : [];
  });

/** Names only, whatever shape the list comes in. */
export const normaliseTenantAdmins = (value: unknown): string[] =>
  list(value).flatMap((item) => {
    const name =
      typeof item === 'string'
        ? text(item)
        : text((item as Record<string, unknown>)?.name);
    return name ? [name] : [];
  });
