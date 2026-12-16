/**
 * Whether a field of a create window is filled in, for the guided walkthrough
 * (SPEED-2095): a required field's card does not let the person move on before
 * it is.
 *
 * Works on what the screen shows, whatever kind of field it is:
 * - a dropdown or a date picker says so itself (`data-has-value`);
 * - a row of choices marks the chosen one (`aria-pressed`);
 * - a text box is filled once something other than spaces is typed, and every
 *   required box inside a group of fields must be;
 * - a field the form itself marks as wrong (`aria-invalid`) is not done.
 */
export type FieldState = 'filled' | 'empty' | 'invalid';

const isBox = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

export function fieldState(
  el: Element | null,
  /** Boxes in the group that have a card of their own, checked there. */
  ignore?: string
): FieldState {
  if (!el) return 'empty';
  const own = (box: Element) => !(ignore && box.matches(ignore));
  const flagged =
    el.getAttribute('aria-invalid') === 'true' ||
    Array.from(el.querySelectorAll('[aria-invalid="true"]')).some(own);
  if (flagged) return 'invalid';

  const hasValue = el.getAttribute('data-has-value');
  if (hasValue !== null) return hasValue === 'true' ? 'filled' : 'empty';

  const choices = el.querySelectorAll('[aria-pressed]');
  if (choices.length) {
    return Array.from(choices).some(
      (choice) => choice.getAttribute('aria-pressed') === 'true'
    )
      ? 'filled'
      : 'empty';
  }

  if (isBox(el)) return el.value.trim() ? 'filled' : 'empty';

  const required = Array.from(
    el.querySelectorAll('input[required], textarea[required]')
  )
    .filter(isBox)
    .filter(own);
  const boxes = required.length
    ? required
    : Array.from(el.querySelectorAll('input, textarea'))
        .filter(isBox)
        .filter(own);
  if (!boxes.length) return 'filled';
  return boxes.every((box) => box.value.trim()) ? 'filled' : 'empty';
}
