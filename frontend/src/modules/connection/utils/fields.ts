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
