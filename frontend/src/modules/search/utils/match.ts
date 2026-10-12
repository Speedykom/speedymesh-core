import type { SearchHit, SearchMatchField } from '../interface';

/** The fields any hit, discoverable ones included, may be matched on. */
const DISCOVERY_FIELDS: readonly SearchMatchField[] = [
  'name',
  'purpose',
  'owner',
  'team',
  'domain',
  'tag',
];

/** Details: named only to a hit the caller may consume. */
const DETAIL_FIELDS: readonly SearchMatchField[] = [
  'description',
  'schema_field',
  'port',
  'flow',
  'task',
];

/** The translation key that names each field in the "matched in" line. */
export const MATCH_FIELD_LABEL_KEYS: Record<SearchMatchField, string> = {
  name: 'search.match.fields.name',
  purpose: 'search.match.fields.purpose',
  owner: 'search.match.fields.owner',
  team: 'search.match.fields.team',
  domain: 'search.match.fields.domain',
  tag: 'search.match.fields.tag',
  description: 'search.match.fields.description',
  schema_field: 'search.match.fields.schema_field',
  port: 'search.match.fields.port',
  flow: 'search.match.fields.flow',
  task: 'search.match.fields.task',
};

export interface HitMatch {
  field: SearchMatchField;
  value: string;
}

/**
 * Where a hit matched, for the "matched in" line under it. A name match is
 * left out: the name is already the hit's title. Fails closed: a detail
 * field on a hit that is not consumable, a field this build does not know,
 * or an empty value gives no line at all.
 */
export const hitMatch = (hit: SearchHit): HitMatch | null => {
  const match = hit.match;
  if (!match || match.field === 'name') return null;
  const value = String(match.value ?? '').trim();
  if (!value) return null;
  if (DISCOVERY_FIELDS.includes(match.field)) {
    return { field: match.field, value };
  }
  if (DETAIL_FIELDS.includes(match.field) && hit.access === 'consumable') {
    return { field: match.field, value };
  }
  return null;
};
