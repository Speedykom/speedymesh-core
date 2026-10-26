// Pure helpers for the connection form, kept free of React and imports so
// independent consumers can run them under plain node.

export interface FieldLike {
  key: string;
  required: boolean;
  secret: boolean;
  default: string | number | null;
  showIf: Record<string, string[]> | null;
}

export type Values = Record<string, string>;

export function isVisible(field: FieldLike, values: Values): boolean {
  if (!field.showIf) return true;
  return Object.entries(field.showIf).every(([key, allowed]) =>
    allowed.includes(values[key] ?? '')
  );
}

export function visibleFields<T extends FieldLike>(
  fields: T[],
  values: Values
): T[] {
  return fields.filter((field) => isVisible(field, values));
}

/** Form values for a new connection, or for editing a saved one (secrets start empty). */
export function initialValues(
  fields: FieldLike[],
  config?: Record<string, string | number>
): Values {
  const values: Values = {};
  fields.forEach((field) => {
    if (field.secret) {
      values[field.key] = '';
    } else if (config && config[field.key] !== undefined) {
      values[field.key] = String(config[field.key]);
    } else {
      values[field.key] =
        field.default === null || field.default === undefined
          ? ''
          : String(field.default);
    }
  });
  return values;
}

/**
 * Required visible fields that are still empty. A saved secret counts as
 * filled: leaving it empty while editing keeps the saved value.
 */
export function missingFields(
  fields: FieldLike[],
  values: Values,
  savedSecrets: string[] = []
): string[] {
  return visibleFields(fields, values)
    .filter((field) => field.required)
    .filter((field) => !(values[field.key] ?? '').trim())
    .filter((field) => !(field.secret && savedSecrets.includes(field.key)))
    .map((field) => field.key);
}

/** The values to send: only visible fields, so hidden ones are not saved. */
export function valuesToSend(fields: FieldLike[], values: Values): Values {
  const out: Values = {};
  visibleFields(fields, values).forEach((field) => {
    out[field.key] = values[field.key] ?? '';
  });
  return out;
}

export type ConnectionHealth = 'success' | 'failed' | 'unknown';

export function healthOf(lastTest: { ok: boolean | null }): ConnectionHealth {
  if (lastTest.ok === true) return 'success';
  if (lastTest.ok === false) return 'failed';
  return 'unknown';
}

// The words under a field that the server gave no placeholder for, by field key.
const PLACEHOLDER_KEYS: Record<string, string> = {
  username: 'username',
  user: 'username',
  login: 'username',
  password: 'password',
  token: 'token',
  api_key: 'apiKey',
  client_id: 'clientId',
  client_secret: 'clientSecret',
};

/** The translation key of a fallback placeholder for this field, or null when there is none. */
export function placeholderKeyFor(fieldKey: string): string | null {
  const name = PLACEHOLDER_KEYS[fieldKey];
  return name ? `connections.form.placeholders.${name}` : null;
}

/** What is kept of a half-filled new connection: everything except secrets. */
export interface ConnectionDraft {
  typeKey: string | null;
  name: string;
  nameTouched: boolean;
  description: string;
  scope: 'user' | 'team';
  teamId: string | null;
  values: Values;
  /** A secret had been typed; it is not kept, so it has to be typed again. */
  hadSecrets: boolean;
  stepIndex: number;
}

/** What stays in the form when another source is picked: only its own fields. */
export function valuesForFields(
  values: Values,
  fields: Array<{ key: string }>
): Values {
  const keys = new Set(fields.map((field) => field.key));
  const kept: Values = {};
  Object.entries(values).forEach(([key, value]) => {
    if (keys.has(key)) kept[key] = value;
  });
  return kept;
}

export function buildConnectionDraft(input: {
  typeKey: string | null;
  name: string;
  nameTouched: boolean;
  description: string;
  scope: 'user' | 'team';
  teamId: string | null;
  values: Values;
  fields: Array<{ key: string; secret?: boolean }>;
  stepIndex: number;
}): ConnectionDraft {
  // An allowlist: only this source's own, non-secret fields are kept. A value
  // typed under another source (e.g. an OAuth client secret before switching to
  // a file) belongs to no field here, so it is never mistaken for plain text.
  const keepKeys = new Set(
    input.fields.filter((field) => !field.secret).map((field) => field.key)
  );
  const secretKeys = new Set(
    input.fields.filter((field) => field.secret).map((field) => field.key)
  );
  const values: Values = {};
  let hadSecrets = false;
  Object.entries(input.values).forEach(([key, value]) => {
    if (secretKeys.has(key)) {
      if ((value ?? '').trim()) hadSecrets = true;
      return;
    }
    if (keepKeys.has(key)) values[key] = value;
  });
  return {
    typeKey: input.typeKey,
    name: input.name,
    nameTouched: input.nameTouched,
    description: input.description,
    scope: input.scope,
    teamId: input.teamId,
    values,
    hadSecrets,
    stepIndex: input.stepIndex,
  };
}

/** A draft is worth keeping once a source was chosen or something was typed. */
export function worthKeeping(draft: ConnectionDraft): boolean {
  return (
    !!draft.typeKey ||
    draft.name.trim() !== '' ||
    draft.description.trim() !== ''
  );
}
